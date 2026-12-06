"""말로 요청한 상품으로 만드는 맞춤 연습.

언어 모델은 요청을 해석해 도구를 고르는 일만 합니다. 상품 조회, 출제, 정답 판정,
채점, 기록은 서버가 하고, 화면에 보이는 상품 이름·분류·메모는 DB 값만 씁니다.
모델이 쓴 문장은 응답에 넣지 않습니다.
"""
import json
import os
import re
import time
import uuid

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .db import connect
from .store_admin import require_admin, require_member, router as admin_router

router = APIRouter(prefix='/api/v1/ai', tags=['AI practice'])

ROUND_SIZE = 5
MODES = ('name', 'similar-photo')
MIN_PRODUCTS, MAX_PRODUCTS = 2, 6
SEARCH_LIMIT = 8        # 도구 한 번이 모델에 돌려주는 상품 수
CANDIDATE_LIMIT = 12    # 확인 화면에 보여 주는 상품 수
MAX_STEPS = 6           # 한 요청에서 모델을 부르는 횟수
MAX_TOOL_CALLS = 12     # 한 요청에서 실행하는 도구 호출 수
MAX_OUTPUT_TOKENS = 256  # 모델 응답 한 번의 길이. 도구 호출에는 충분하고, 긴 설명은 여기서 끊깁니다.
REQUESTS_PER_WINDOW = 20
# 생각 단계가 없는 판을 씁니다. qwen3:4b(생각 전용 판)는 도구를 부르기 전에 제한 시간을 넘겼습니다.
DEFAULT_MODEL = 'qwen3:4b-instruct'

SYSTEM = '''당신은 베이커리 근무자의 상품 구분 연습을 준비하는 도우미입니다. 설명 문장은 쓰지 않고 도구만 호출합니다.
1. 사용자가 헷갈린다고 말한 상품을 search_products로 하나씩 찾습니다. 검색어에는 상품 이름만 넣습니다.
2. 찾은 상품 가운데 사진이 있는(has_photo가 true인) 상품이 2~6개이면 다른 도구를 부르지 말고 바로 create_practice_session을 호출하고 끝냅니다. 사진이 없는 상품은 넣지 않습니다.
3. 찾은 상품이 하나뿐이거나 사용자가 "비슷한" 상품을 원할 때에만 get_similar_products를 호출하고, 그 결과를 합쳐 create_practice_session을 호출합니다.
4. 사진이 있는 상품이 6개를 넘으면 도구를 더 부르지 말고 "직접 골라 주세요"라고만 답합니다.
5. 상품 id는 도구 결과에 나온 것만 씁니다. 도구 결과에 없는 상품이나 특징을 지어내지 않습니다.
6. 상품을 찾지 못하면 다른 검색어로 한두 번 더 찾아보고, 그래도 없으면 도구를 부르지 말고 "찾지 못했습니다"라고만 답합니다.
7. 상품 연습과 관계없는 요청에는 도구를 부르지 말고 "찾지 못했습니다"라고만 답합니다.'''


def _tool(name, description, properties, required):
    return {'type': 'function', 'function': {'name': name, 'description': description, 'parameters': {
        'type': 'object', 'properties': properties, 'required': required}}}


_IDS = {'type': 'array', 'items': {'type': 'integer'}, 'description': '도구 결과에 나온 상품 id 목록'}
TOOLS = [
    _tool('search_products', '현재 공간에 등록된 상품을 이름 일부로 찾습니다. 상품 하나마다 한 번씩 호출합니다.',
          {'query': {'type': 'string', 'description': '상품 이름 또는 이름의 일부'}}, ['query']),
    _tool('get_similar_products', '관리자가 승인한 유사 상품 그룹에서 함께 헷갈리는 상품을 찾습니다.',
          {'product_id': {'type': 'integer', 'description': 'search_products 결과에 나온 상품 id'}}, ['product_id']),
    _tool('get_product_facts', '상품의 POS 분류와 관리자가 등록한 구별 메모를 확인합니다. 메모가 없으면 비어 있습니다.',
          {'product_ids': _IDS}, ['product_ids']),
    _tool('create_practice_session', '연습할 상품 묶음(2~6개)을 제안합니다. 사용자가 화면에서 확인한 뒤 연습이 시작됩니다.',
          {'product_ids': _IDS}, ['product_ids']),
]


class ModelError(Exception):
    """모델 연결 실패, 시간 초과, 형식이 맞지 않는 응답."""


class OllamaClient:
    """로컬 Ollama의 /api/chat을 부릅니다. 응답은 한 번에 받습니다."""

    def __init__(self, url, model):
        self.url, self.model = url, model

    def chat(self, messages, tools, timeout):
        try:
            response = httpx.post(self.url + '/api/chat', timeout=timeout, json={
                'model': self.model, 'messages': messages, 'tools': tools,
                'stream': False, 'think': False,
                'options': {'temperature': 0, 'num_predict': MAX_OUTPUT_TOKENS}})
            response.raise_for_status()
            message = response.json()['message']
            calls = []
            for call in message.get('tool_calls') or []:
                arguments = call['function'].get('arguments')
                if isinstance(arguments, str):
                    # 문자열 JSON으로 주는 모델도 있습니다. 풀리지 않으면 인자 검증에서 거절합니다.
                    try:
                        arguments = json.loads(arguments)
                    except ValueError:
                        pass
                calls.append({'name': call['function'].get('name'), 'arguments': arguments})
        except (httpx.HTTPError, KeyError, TypeError, ValueError, AttributeError) as error:
            raise ModelError(type(error).__name__) from error
        return {'content': message.get('content') or '', 'tool_calls': calls, 'raw': message}


def settings():
    if os.environ.get('BREAD_AI_PROVIDER', '').strip().lower() != 'ollama':
        return None
    try:
        timeout = float(os.environ.get('BREAD_AI_TIMEOUT', '60'))
    except ValueError:
        timeout = 60.0
    return {'url': os.environ.get('BREAD_AI_URL', 'http://127.0.0.1:11434').rstrip('/'),
            'model': os.environ.get('BREAD_AI_MODEL', DEFAULT_MODEL), 'timeout': max(1.0, timeout)}


def get_client():
    """설정이 없으면 None. 테스트는 이 함수를 바꿔 응답을 미리 정해 둡니다."""
    config = settings()
    return OllamaClient(config['url'], config['model']) if config else None


def model_timeout():
    config = settings()
    return config['timeout'] if config else 60.0


# ---- 도구: 읽기 전용이며, 공간은 서버가 넣습니다 -----------------------------------

class SearchArgs(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    query: str = Field(min_length=1, max_length=60)


class SimilarArgs(BaseModel):
    model_config = ConfigDict(extra='forbid')
    product_id: int


class IdsArgs(BaseModel):
    model_config = ConfigDict(extra='forbid')
    product_ids: list[int] = Field(min_length=1, max_length=SEARCH_LIMIT)


class Run:
    """요청 하나가 진행되는 동안의 상태."""

    def __init__(self, scope):
        self.scope = scope
        self.found = {}      # 도구가 돌려준 상품만 이후 호출과 연습 후보에 쓸 수 있습니다.
        self.proposed = []
        self.trace = []


def scoped_products(db, scope):
    from .pos import catalog
    return {p['id']: p for p in catalog(db, scope[1])['products']}


def playable(product):
    return bool(product['illustration']) and not product.get('manual_price')


def squash(text):
    return re.sub(r'[^0-9a-z가-힣]', '', text.casefold())


def notes_for(db, store_id, ids):
    if not ids:
        return {}
    marks = ','.join('?' * len(ids))
    return {row['product_id']: row for row in db.execute(
        f'SELECT product_id,note,source FROM product_notes WHERE store_id=? AND product_id IN ({marks})',
        (store_id, *ids))}


def remember_found(run, products):
    listed = [{'id': p['id'], 'name': p['name'], 'category_name': p['category_name'], 'has_photo': playable(p)}
              for p in products]
    for item in listed:
        run.found[item['id']] = item
    return listed


def unknown_ids(run, ids):
    missing = [pid for pid in ids if pid not in run.found]
    return {'error': f'도구 결과에 없는 상품 id입니다: {missing}. search_products로 먼저 찾으세요.'} if missing else None


def search_products(run, db, args):
    query = squash(args.query)
    if len(query) < 2:
        return {'error': '상품 이름을 두 글자 이상 넣으세요.'}, '검색어가 너무 짧아 거절'
    products = scoped_products(db, run.scope)
    names = {pid: squash(p['name']) for pid, p in products.items()}
    matched = [pid for pid, name in names.items() if query in name]
    if not matched:
        # 문장을 통째로 넘긴 경우에는 이름 전체가 들어 있는 상품을 찾습니다.
        matched = [pid for pid, name in names.items() if len(name) >= 2 and name in query]
    matched.sort(key=lambda pid: (names[pid] != query, len(names[pid]), pid))
    listed = remember_found(run, [products[pid] for pid in matched[:SEARCH_LIMIT]])
    result = {'products': listed, 'total': len(matched)}
    if len(matched) > SEARCH_LIMIT:
        result['note'] = '결과가 많습니다. 더 구체적인 이름으로 검색하세요.'
    return result, f'“{args.query}” 검색 · {len(matched)}개 찾음'


def get_similar_products(run, db, args):
    error = unknown_ids(run, [args.product_id])
    if error:
        return error, '검색 결과에 없는 상품 번호라 거절'
    from .quiz_groups import groups
    products = scoped_products(db, run.scope)
    similar = []
    for group in groups(db, run.scope[1]):
        if group['status'] == 'approved' and group['enabled'] and args.product_id in group['product_ids']:
            similar += [pid for pid in group['product_ids']
                        if pid != args.product_id and pid in products and pid not in similar]
    listed = remember_found(run, [products[pid] for pid in similar[:SEARCH_LIMIT]])
    return {'similar': listed}, f'{run.found[args.product_id]["name"]}의 승인된 유사 그룹 · {len(listed)}개 찾음'


def get_product_facts(run, db, args):
    ids = list(dict.fromkeys(args.product_ids))
    error = unknown_ids(run, ids)
    if error:
        return error, '검색 결과에 없는 상품 번호라 거절'
    notes = notes_for(db, run.scope[1], ids)
    facts = [{**run.found[pid], 'note': notes[pid]['note'] if pid in notes else None,
              'note_source': notes[pid]['source'] if pid in notes else None} for pid in ids]
    return {'facts': facts}, f'상품 {len(ids)}개 자료 확인 · 등록된 메모 {len(notes)}개'


def create_practice_session(run, db, args):
    ids = list(dict.fromkeys(args.product_ids))
    error = unknown_ids(run, ids)
    if error:
        return error, '검색 결과에 없는 상품 번호라 거절'
    if not MIN_PRODUCTS <= len(ids) <= MAX_PRODUCTS:
        return {'error': f'서로 다른 상품 {MIN_PRODUCTS}~{MAX_PRODUCTS}개가 필요합니다.'}, '상품 수가 맞지 않아 거절'
    without_photo = [pid for pid in ids if not run.found[pid]['has_photo']]
    if without_photo:
        return {'error': f'사진이 없어 출제할 수 없는 상품입니다: {without_photo}. 이 상품을 빼고 다시 호출하세요.'}, '사진 없는 상품이 있어 거절'
    run.proposed = ids
    return {'ok': True, 'note': '사용자 확인을 기다립니다.'}, f'연습 상품 {len(ids)}개 제안'


HANDLERS = {
    'search_products': (SearchArgs, search_products),
    'get_similar_products': (SimilarArgs, get_similar_products),
    'get_product_facts': (IdsArgs, get_product_facts),
    'create_practice_session': (IdsArgs, create_practice_session),
}


def execute(run, call):
    """허용 목록과 인자를 확인한 뒤에만 실행합니다. 거절한 호출도 기록합니다."""
    name = call.get('name')
    if name not in HANDLERS:
        result, detail, name = {'error': '허용되지 않은 도구입니다.'}, '허용 목록에 없는 도구라 거절', 'unknown'
    else:
        schema, handler = HANDLERS[name]
        try:
            args = schema.model_validate(call.get('arguments'))
        except ValidationError:
            result, detail = {'error': '인자가 올바르지 않습니다. 정해진 인자만 쓰세요.'}, '인자가 정해진 형식과 달라 거절'
        else:
            with connect() as db:
                result, detail = handler(run, db, args)
    run.trace.append({'tool': name, 'ok': 'error' not in result, 'detail': detail})
    return result


def converse(client, run, message, timeout):
    deadline = time.monotonic() + timeout
    messages = [{'role': 'system', 'content': SYSTEM}, {'role': 'user', 'content': message}]
    executed = 0
    for _ in range(MAX_STEPS):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise ModelError('timeout')
        reply = client.chat(messages, TOOLS, remaining)
        calls = reply.get('tool_calls') or []
        if not calls:
            return
        messages.append(reply.get('raw') or {'role': 'assistant', 'content': reply.get('content', ''), 'tool_calls': [
            {'function': {'name': call.get('name'), 'arguments': call.get('arguments')}} for call in calls]})
        for call in calls:
            if executed >= MAX_TOOL_CALLS:
                return
            executed += 1
            result = execute(run, call)
            messages.append({'role': 'tool', 'tool_name': str(call.get('name')),
                             'content': json.dumps(result, ensure_ascii=False)})
            if run.proposed:
                return


# ---- 응답: DB 값으로만 만듭니다 ----------------------------------------------------

def cards(db, scope, ids):
    products = scoped_products(db, scope)
    notes = notes_for(db, scope[1], ids)
    return [{'id': pid, 'name': p['name'], 'category_name': p['category_name'],
             'illustration': p['illustration'], 'has_photo': playable(p),
             'note': notes[pid]['note'] if pid in notes else None,
             'note_source': notes[pid]['source'] if pid in notes else None}
            for pid in ids for p in [products.get(pid)] if p]


MESSAGES = {
    'proposal': '연습할 상품을 찾았어요. 맞는지 확인하고 시작해 주세요.',
    'candidates': '상품은 찾았지만 연습 묶음을 정하지 못했어요. 연습할 상품을 두 개 이상 골라 주세요.',
    'interrupted': 'AI 응답이 중간에 끊겼어요. 지금까지 찾은 상품에서 직접 골라 주세요.',
    'no_match': '이 공간에서 요청하신 상품을 찾지 못했어요. 상품 이름을 조금 더 정확히 적어 주세요.',
    'fallback': 'AI 모델이 응답하지 않았어요. 일반 퀴즈로 연습할 수 있어요.',
    'disabled': '이 서버에는 AI 모델이 연결되어 있지 않아요. 일반 퀴즈로 연습할 수 있어요.',
}


class PracticeRequest(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    message: str = Field(min_length=2, max_length=200)


class SessionInput(BaseModel):
    model_config = ConfigDict(extra='forbid')
    request_id: str = Field(min_length=1, max_length=64)
    product_ids: list[int] = Field(min_length=MIN_PRODUCTS, max_length=MAX_PRODUCTS)


@router.get('/status')
def status(scope=Depends(require_member)):
    client = get_client()
    return {'enabled': client is not None, 'model': getattr(client, 'model', None),
            'round_size': ROUND_SIZE, 'min_products': MIN_PRODUCTS, 'max_products': MAX_PRODUCTS}


@router.post('/practice-requests')
def request_practice(body: PracticeRequest, scope=Depends(require_member)):
    client = get_client()
    run = Run(scope)
    failed = False
    if client is not None:
        from .auth import limit_attempt
        limit_attempt('ai-practice', scope[0], REQUESTS_PER_WINDOW)
        try:
            # 모델을 기다리는 동안에는 DB 쓰기 트랜잭션을 열어 두지 않습니다.
            converse(client, run, body.message, model_timeout())
        except ModelError:
            failed = True
    ordered = run.proposed + [pid for pid in run.found if pid not in run.proposed]
    if client is None:
        state, message = 'fallback', MESSAGES['disabled']
    elif run.proposed:
        state, message = 'proposal', MESSAGES['proposal']
    elif run.found:
        state, message = 'candidates', MESSAGES['interrupted' if failed else 'candidates']
    elif failed:
        state, message = 'fallback', MESSAGES['fallback']
    else:
        state, message = 'no_match', MESSAGES['no_match']
    request_id = uuid.uuid4().hex
    with connect() as db:
        shown = cards(db, scope, ordered[:CANDIDATE_LIMIT])
        db.execute('''INSERT INTO ai_practice_requests(id,user_id,store_id,message,status,candidate_ids,
                      proposed_ids,trace,model) VALUES(?,?,?,?,?,?,?,?,?)''',
                   (request_id, scope[0], scope[1], body.message, state,
                    json.dumps([card['id'] for card in shown]), json.dumps(run.proposed),
                    json.dumps(run.trace, ensure_ascii=False), getattr(client, 'model', None)))
    return {'id': request_id, 'status': state, 'message': message, 'candidates': shown,
            'proposed_ids': run.proposed, 'trace': run.trace, 'model': getattr(client, 'model', None)}


def own_session(db, session_id, scope):
    row = db.execute('SELECT * FROM ai_practice_sessions WHERE id=? AND user_id=? AND store_id=?',
                     (session_id, scope[0], scope[1])).fetchone()
    if row is None:
        raise HTTPException(404, '연습을 찾을 수 없어요.')
    return row


def session_questions(db, session_id):
    return db.execute('''SELECT q.position, e.mode, e.snapshot, e.correct, e.completed_at
                         FROM ai_practice_questions q JOIN store_exercises e ON e.id=q.exercise_id
                         WHERE q.session_id=? ORDER BY q.position''', (session_id,)).fetchall()


def session_view(db, session, scope):
    # 아직 풀지 않은 문항의 정답 상품은 넣지 않습니다.
    done = [row for row in session_questions(db, session['id']) if row['completed_at']]
    return {'id': session['id'], 'total': ROUND_SIZE, 'answered': len(done),
            'correct': sum(bool(row['correct']) for row in done),
            'products': cards(db, scope, json.loads(session['product_ids'])),
            'results': [{'position': row['position'], 'mode': row['mode'], 'is_correct': bool(row['correct']),
                         'product_name': json.loads(row['snapshot'])['product']['name']} for row in done]}


@router.post('/practice-sessions')
def start_session(body: SessionInput, scope=Depends(require_member)):
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        request = db.execute('SELECT * FROM ai_practice_requests WHERE id=? AND user_id=? AND store_id=?',
                             (body.request_id, scope[0], scope[1])).fetchone()
        if request is None:
            raise HTTPException(404, '연습 요청을 찾을 수 없어요.')
        ids = list(dict.fromkeys(body.product_ids))
        if len(ids) < MIN_PRODUCTS or not set(ids) <= set(json.loads(request['candidate_ids'])):
            raise HTTPException(422, '확인 화면에 나온 상품 중에서 서로 다른 상품을 두 개 이상 골라 주세요.')
        products = scoped_products(db, scope)
        if any(pid not in products or not playable(products[pid]) for pid in ids):
            raise HTTPException(409, '사진이 없거나 바뀐 상품이 있어요. 다시 요청해 주세요.')
        session_id = uuid.uuid4().hex
        db.execute('INSERT INTO ai_practice_sessions(id,request_id,user_id,store_id,product_ids) VALUES(?,?,?,?,?)',
                   (session_id, request['id'], scope[0], scope[1], json.dumps(ids)))
        return session_view(db, own_session(db, session_id, scope), scope)


@router.get('/practice-sessions/{session_id}')
def session_state(session_id: str, scope=Depends(require_member)):
    with connect() as db:
        return session_view(db, own_session(db, session_id, scope), scope)


@router.post('/practice-sessions/{session_id}/questions')
def next_question(session_id: str, scope=Depends(require_member)):
    from .learning import build_question
    from .store_learning import remember
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        session = own_session(db, session_id, scope)
        rows = session_questions(db, session_id)
        if rows and rows[-1]['completed_at'] is None:
            # 풀지 않은 문항이 있으면 새로 만들지 않고 같은 문항을 돌려줍니다.
            return {'position': len(rows), 'total': ROUND_SIZE,
                    'question': json.loads(rows[-1]['snapshot'])['question']}
        if len(rows) >= ROUND_SIZE:
            raise HTTPException(409, f'이 연습은 {ROUND_SIZE}문항을 모두 풀었어요.')
        product_ids = json.loads(session['product_ids'])
        asked = [json.loads(row['snapshot'])['product']['id'] for row in rows]
        # 고른 상품이 한 번씩 돌아가며 나오고, 한 바퀴를 돌면 다시 시작합니다.
        this_round = asked[len(asked) - len(asked) % len(product_ids):]
        mode = MODES[len(rows) % len(MODES)]
        public, target, correct_id, allowed = build_question(db, mode, this_round, scope, groups=[product_ids])
        remember(db, public['id'], scope, mode, {'product': target, 'correct_id': correct_id, 'options': allowed,
                                                 'question': public, 'source': 'ai-practice'})
        db.execute('INSERT INTO ai_practice_questions VALUES(?,?,?)', (session_id, len(rows) + 1, public['id']))
        return {'position': len(rows) + 1, 'total': ROUND_SIZE, 'question': public}


# ---- 관리자가 등록하는 구별 메모 ---------------------------------------------------

class NoteInput(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    product_id: int
    note: str = Field(max_length=200)
    source: str = Field(default='', max_length=60)


def all_notes(db, store_id):
    return {'notes': [dict(row) for row in db.execute(
        'SELECT product_id,note,source,updated_at FROM product_notes WHERE store_id=? ORDER BY product_id', (store_id,))]}


@admin_router.get('/product-notes')
def list_notes(scope=Depends(require_member)):
    with connect() as db:
        return all_notes(db, scope[1])


@admin_router.post('/product-notes')
def save_note(body: NoteInput, scope=Depends(require_admin)):
    with connect() as db:
        db.execute('BEGIN IMMEDIATE')
        if body.product_id not in scoped_products(db, scope):
            raise HTTPException(404, '이 공간의 상품을 찾을 수 없어요.')
        if not body.note:
            db.execute('DELETE FROM product_notes WHERE store_id=? AND product_id=?', (scope[1], body.product_id))
        elif not body.source:
            raise HTTPException(422, '메모의 출처를 적어 주세요.')
        else:
            db.execute('''INSERT INTO product_notes(store_id,product_id,note,source,updated_by) VALUES(?,?,?,?,?)
                          ON CONFLICT(store_id,product_id) DO UPDATE SET note=excluded.note,source=excluded.source,
                          updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP''',
                       (scope[1], body.product_id, body.note, body.source, scope[0]))
        return all_notes(db, scope[1])
