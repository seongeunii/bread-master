"""맞춤 연습: 모델 응답을 미리 정해 두고 도구 경계, 공간 격리, 출제·채점을 확인합니다.

실제 언어 모델은 부르지 않습니다. 모델의 정확도는 이 테스트의 대상이 아닙니다.
"""
import json

import httpx
import pytest

from app import ai_practice, auth, db

from test_assessments import approve_worker, register, switch
from test_quiz_groups import H, owner  # noqa: F401

BUTTER, CHOCO, ALMOND, SALT = 1, 11, 12, 5


class Scripted:
    """정해 둔 순서대로 응답하는 가짜 모델. 받은 대화는 seen에 남깁니다."""
    model = 'scripted-test'

    def __init__(self, *steps):
        self.steps, self.seen = list(steps), []

    def chat(self, messages, tools, timeout):
        self.seen.append(json.loads(json.dumps(messages)))
        step = self.steps.pop(0) if self.steps else {}
        if isinstance(step, Exception):
            raise step
        return {'content': step.get('content', ''), 'tool_calls': step.get('calls', [])}


def call(name, **arguments):
    return {'name': name, 'arguments': arguments}


def use(monkeypatch, *steps):
    client = Scripted(*steps)
    monkeypatch.setattr(ai_practice, 'get_client', lambda: client)
    return client


def post(client, path, body=None):
    return client.post('/api/v1' + path, json=body or {}, headers=H)


def ask(client, message='버터 크루아상이랑 초코 크루아상이 헷갈려요'):
    return post(client, '/ai/practice-requests', {'message': message})


def tool_results(model):
    return [json.loads(m['content']) for m in model.seen[-1] if m['role'] == 'tool']


def croissant_steps():
    return ({'calls': [call('search_products', query='버터 크루아상'), call('search_products', query='초코 크루아상')]},
            {'calls': [call('get_product_facts', product_ids=[BUTTER, CHOCO])]},
            {'calls': [call('create_practice_session', product_ids=[BUTTER, CHOCO])]})


def test_request_confirmation_five_questions_and_server_grading(owner, monkeypatch):
    client, store = owner
    model = use(monkeypatch, *croissant_steps())
    assert client.get('/api/v1/ai/status').json()['enabled'] is True

    proposal = ask(client).json()
    assert proposal['status'] == 'proposal' and proposal['proposed_ids'] == [BUTTER, CHOCO]
    assert [(c['id'], c['name'], c['category_name']) for c in proposal['candidates']] == [
        (BUTTER, '예시 버터 크루아상', '페이스트리'), (CHOCO, '예시 초코 크루아상', '페이스트리')]
    assert [(t['tool'], t['ok']) for t in proposal['trace']] == [
        ('search_products', True), ('search_products', True),
        ('get_product_facts', True), ('create_practice_session', True)]
    # 모델에는 시스템 지시와 사용자 문장, 도구 결과만 전달합니다.
    assert [m['role'] for m in model.seen[-1]] == ['system', 'user', 'assistant', 'tool', 'tool', 'assistant', 'tool']
    assert model.seen[-1][3]['tool_name'] == 'search_products'

    session = post(client, '/ai/practice-sessions', {'request_id': proposal['id'], 'product_ids': [BUTTER, CHOCO]}).json()
    assert session['answered'] == 0 and session['total'] == 5
    path = f"/ai/practice-sessions/{session['id']}"
    expected_correct = 0
    for position in range(1, 6):
        issued = post(client, path + '/questions').json()
        question = issued['question']
        assert issued['position'] == position
        assert question['mode'] == ('name' if position % 2 else 'similar-photo')
        assert {option['id'] for option in question['options']} == {BUTTER, CHOCO}
        assert 'correct' not in json.dumps(question)
        # 풀기 전에는 같은 문항을 다시 주고, 요약에도 정답이 드러나지 않습니다.
        assert post(client, path + '/questions').json()['question']['id'] == question['id']
        assert len(client.get('/api/v1' + path).json()['results']) == position - 1
        selected = BUTTER
        result = post(client, f"/questions/{question['id']}/answer", {'selected_id': selected, 'elapsed_ms': 900}).json()
        assert result['is_correct'] == (result['correct_product']['id'] == selected)
        expected_correct += result['is_correct']
    assert post(client, path + '/questions').status_code == 409

    summary = client.get('/api/v1' + path).json()
    assert (summary['answered'], summary['correct']) == (5, expected_correct)
    # 고른 두 상품이 번갈아 정답이 됩니다.
    names = [item['product_name'] for item in summary['results']]
    assert names.count('예시 버터 크루아상') >= 2 and names.count('예시 초코 크루아상') >= 2
    # 일반 퀴즈와 같은 연습 기록·오답 노트에 남습니다.
    history = client.get('/api/v1/store-admin/my-learning').json()
    assert len(history['attempts']) == 5
    assert sum(mode['attempts'] for mode in history['by_mode'].values()) == 5


def test_only_allowed_tools_arguments_and_searched_ids_are_executed(owner, monkeypatch):
    client, store = owner
    model = use(monkeypatch,
                {'calls': [call('delete_products', product_ids=[BUTTER])]},
                {'calls': [call('search_products', query='소금빵', store_id='another-store')]},
                {'calls': [{'name': 'search_products', 'arguments': '소금빵'}]},
                {'calls': [call('get_similar_products', product_id=SALT)]},
                {'calls': [call('create_practice_session', product_ids=[BUTTER, CHOCO])]},
                {'content': '예시 소금빵은 겉이 바삭합니다.'})
    result = ask(client, '소금빵 종류가 헷갈려요').json()
    assert result['status'] == 'no_match' and result['candidates'] == [] and result['proposed_ids'] == []
    assert [(t['tool'], t['ok']) for t in result['trace']] == [
        ('unknown', False), ('search_products', False), ('search_products', False),
        ('get_similar_products', False), ('create_practice_session', False)]
    assert all('error' in item for item in tool_results(model))
    # 모델이 쓴 문장과 허용되지 않은 도구 이름은 응답에 넣지 않습니다.
    assert '바삭' not in json.dumps(result, ensure_ascii=False)
    assert 'delete_products' not in json.dumps(result)


def test_similar_group_lookup_and_photo_requirement(owner, monkeypatch):
    client, store = owner
    with db.connect() as conn:      # 화면에서는 사진을 비울 수 없어 사진 없는 상품을 직접 만듭니다.
        conn.execute("UPDATE store_menus SET illustration='' WHERE store_id=? AND product_id=?", (store['id'], SALT))
    model = use(monkeypatch,
                {'calls': [call('search_products', query='치즈소금')]},
                {'calls': [call('get_similar_products', product_id='10')]},
                {'calls': [call('create_practice_session', product_ids=[10, 9, SALT])]},
                {'calls': [call('create_practice_session', product_ids=[10, 9])]})
    result = ask(client, '치즈 소금빵이랑 비슷한 빵').json()
    assert result['status'] == 'proposal' and result['proposed_ids'] == [10, 9]
    assert [t['ok'] for t in result['trace']] == [True, True, False, True]
    similar = tool_results(model)[1]['similar']
    assert {item['id'] for item in similar} == {SALT, 9}
    assert next(item for item in similar if item['id'] == SALT)['has_photo'] is False
    # 사진이 없는 상품은 후보에는 보이지만 연습에 넣을 수 없습니다.
    assert [c['id'] for c in result['candidates']] == [10, 9, SALT]
    assert post(client, '/ai/practice-sessions', {'request_id': result['id'], 'product_ids': [10, SALT]}).status_code == 409


def test_products_requests_and_sessions_stay_inside_the_space(owner, monkeypatch):
    client, store = owner
    owner_token = client.cookies[auth.COOKIE_NAME]
    use(monkeypatch, *croissant_steps())
    proposal = ask(client).json()
    session = post(client, '/ai/practice-sessions', {'request_id': proposal['id'], 'product_ids': [BUTTER, CHOCO]}).json()
    post(client, '/store-admin/product-notes', {'product_id': BUTTER, 'note': '반달 모양', 'source': '점주 설명'}).raise_for_status()

    switch(client)
    register(client, 'outsider')
    post(client, '/workspaces/personal').raise_for_status()
    secret = post(client, '/store-admin/menu', {'name': '비밀 단팥빵', 'category_id': 1, 'pos_slot': 0, 'price': 2000}).json()['products'][0]
    # 다른 사람의 요청·연습·메모는 보이지 않습니다.
    assert post(client, '/ai/practice-sessions', {'request_id': proposal['id'], 'product_ids': [BUTTER, CHOCO]}).status_code == 404
    assert post(client, f"/ai/practice-sessions/{session['id']}/questions").status_code == 404
    assert client.get(f"/api/v1/ai/practice-sessions/{session['id']}").status_code == 404
    assert client.get('/api/v1/store-admin/product-notes').json() == {'notes': []}
    # 이 공간에 없는 상품은 검색되지 않습니다.
    model = use(monkeypatch, {'calls': [call('search_products', query='크루아상')]})
    assert ask(client, '크루아상이 헷갈려요').json()['status'] == 'no_match'
    assert tool_results(model) == [{'products': [], 'total': 0}]

    switch(client, owner_token)
    model = use(monkeypatch,
                {'calls': [call('search_products', query='단팥빵')]},
                {'calls': [call('get_product_facts', product_ids=[secret['id']])]},
                {'calls': [call('create_practice_session', product_ids=[secret['id'], BUTTER])]})
    result = ask(client, '비밀 단팥빵이 헷갈려요').json()
    assert result['status'] == 'no_match' and '단팥' not in json.dumps(tool_results(model), ensure_ascii=False)
    forged = {'request_id': proposal['id'], 'product_ids': [BUTTER, secret['id']]}
    assert post(client, '/ai/practice-sessions', forged).status_code == 422


def test_confirmation_accepts_only_products_shown_for_that_request(owner, monkeypatch):
    client, store = owner
    use(monkeypatch, *croissant_steps())
    proposal = ask(client).json()

    def confirm(ids, request_id=proposal['id']):
        return post(client, '/ai/practice-sessions', {'request_id': request_id, 'product_ids': ids}).status_code

    assert confirm([BUTTER]) == 422
    assert confirm([BUTTER, BUTTER]) == 422
    assert confirm([BUTTER, ALMOND]) == 422      # 이 공간의 상품이지만 이번 요청에서 찾은 상품이 아닙니다.
    assert confirm([BUTTER, CHOCO], 'missing') == 404
    assert confirm([CHOCO, BUTTER]) == 200


def test_model_failure_timeout_and_missing_setup_fall_back_to_regular_quiz(owner, monkeypatch):
    client, store = owner
    monkeypatch.delenv('BREAD_AI_PROVIDER', raising=False)
    assert client.get('/api/v1/ai/status').json()['enabled'] is False
    off = ask(client).json()
    assert off['status'] == 'fallback' and '연결되어 있지 않아요' in off['message'] and off['trace'] == []

    use(monkeypatch, ai_practice.ModelError('ConnectError'))
    failed = ask(client)
    assert failed.status_code == 200 and failed.json()['status'] == 'fallback'

    # 찾은 상품이 있으면 끊긴 뒤에도 직접 고를 수 있습니다.
    use(monkeypatch, {'calls': [call('search_products', query='크루아상')]}, ai_practice.ModelError('ReadTimeout'))
    partial = ask(client).json()
    assert partial['status'] == 'candidates' and '끊겼어요' in partial['message']
    assert {c['id'] for c in partial['candidates']} == {BUTTER, CHOCO, ALMOND}
    assert post(client, '/ai/practice-sessions', {'request_id': partial['id'], 'product_ids': [CHOCO, ALMOND]}).status_code == 200

    model = use(monkeypatch, *croissant_steps())
    monkeypatch.setattr(ai_practice, 'model_timeout', lambda: 0)
    assert ask(client).json()['status'] == 'fallback' and model.seen == []


def test_tool_loop_and_request_rate_are_bounded(owner, monkeypatch):
    client, store = owner
    endless = [{'calls': [call('search_products', query='크루아상')]}] * 50
    model = use(monkeypatch, *endless)
    result = ask(client).json()
    assert len(model.seen) == ai_practice.MAX_STEPS and len(result['trace']) == ai_practice.MAX_STEPS
    assert result['status'] == 'candidates'

    burst = use(monkeypatch, {'calls': [call('search_products', query='크루아상')] * 50})
    assert len(ask(client).json()['trace']) == ai_practice.MAX_TOOL_CALLS and len(burst.seen) == 1

    monkeypatch.setattr(ai_practice, 'REQUESTS_PER_WINDOW', 3)
    assert ask(client).status_code == 200
    assert ask(client).status_code == 429


def test_notes_are_admin_written_sourced_and_shown_as_registered(owner, monkeypatch):
    client, store = owner
    owner_token = client.cookies[auth.COOKIE_NAME]

    def note(**body):
        return post(client, '/store-admin/product-notes', body)

    assert note(product_id=BUTTER, note='반달 모양, 줄무늬 없음').status_code == 422      # 출처 없음
    assert note(product_id=999999, note='없는 상품', source='점주 설명').status_code == 404
    assert note(product_id=BUTTER, note='반달 모양, 줄무늬 없음', source='점주 설명', store_id='x').status_code == 422
    saved = note(product_id=BUTTER, note='반달 모양, 줄무늬 없음', source='점주 설명').json()['notes']
    assert [(n['product_id'], n['note'], n['source']) for n in saved] == [(BUTTER, '반달 모양, 줄무늬 없음', '점주 설명')]

    model = use(monkeypatch, *croissant_steps())
    proposal = ask(client).json()
    butter, choco = proposal['candidates']
    assert (butter['note'], butter['note_source']) == ('반달 모양, 줄무늬 없음', '점주 설명')
    assert (choco['note'], choco['note_source']) == (None, None)     # 등록된 자료가 없으면 비워 둡니다.
    facts = tool_results(model)[2]['facts']
    assert [(f['id'], f['note'], f['note_source']) for f in facts] == [
        (BUTTER, '반달 모양, 줄무늬 없음', '점주 설명'), (CHOCO, None, None)]

    worker_id, worker_token = approve_worker(client, owner_token, store['invite_code'], 'worker')
    switch(client, worker_token)
    assert len(client.get('/api/v1/store-admin/product-notes').json()['notes']) == 1
    assert note(product_id=CHOCO, note='근무자가 쓴 메모', source='근무자').status_code == 403
    switch(client, owner_token)
    assert note(product_id=BUTTER, note='').json() == {'notes': []}


def test_guests_cannot_use_ai_practice(owner, monkeypatch):
    client, store = owner
    model = use(monkeypatch, *croissant_steps())
    switch(client)
    assert client.get('/api/v1/ai/status').status_code == 403
    assert ask(client).status_code == 403
    assert post(client, '/ai/practice-sessions', {'request_id': 'x', 'product_ids': [BUTTER, CHOCO]}).status_code == 403
    assert client.get('/api/v1/store-admin/product-notes').status_code == 403
    assert model.seen == []


def test_ollama_client_request_shape_and_error_mapping(monkeypatch):
    sent = {}

    def fake_post(url, json, timeout):
        sent.update(url=url, body=json, timeout=timeout)
        return httpx.Response(200, request=httpx.Request('POST', url), json={'message': {
            'role': 'assistant', 'content': '', 'tool_calls': [
                {'function': {'name': 'search_products', 'arguments': {'query': '소금빵'}}},
                {'function': {'name': 'get_similar_products', 'arguments': '{"product_id": 5}'}},
                {'function': {'name': 'search_products', 'arguments': '소금빵'}}]}})

    monkeypatch.setattr(ai_practice.httpx, 'post', fake_post)
    reply = ai_practice.OllamaClient('http://127.0.0.1:11434', 'qwen3:4b-instruct').chat([{'role': 'user', 'content': 'x'}], ai_practice.TOOLS, 12)
    assert sent['url'] == 'http://127.0.0.1:11434/api/chat' and sent['timeout'] == 12
    assert sent['body']['model'] == 'qwen3:4b-instruct' and sent['body']['stream'] is False
    assert sent['body']['think'] is False and sent['body']['options'] == {'temperature': 0, 'num_predict': ai_practice.MAX_OUTPUT_TOKENS}
    assert [tool['function']['name'] for tool in sent['body']['tools']] == list(ai_practice.HANDLERS)
    assert reply['tool_calls'] == [
        {'name': 'search_products', 'arguments': {'query': '소금빵'}},
        {'name': 'get_similar_products', 'arguments': {'product_id': 5}},
        {'name': 'search_products', 'arguments': '소금빵'}]

    def broken(url, json, timeout):
        return httpx.Response(500, request=httpx.Request('POST', url), text='model not found')

    def timed_out(url, json, timeout):
        raise httpx.ReadTimeout('too slow')

    def malformed(url, json, timeout):
        return httpx.Response(200, request=httpx.Request('POST', url), json={'error': 'no message'})

    for failing in (broken, timed_out, malformed):
        monkeypatch.setattr(ai_practice.httpx, 'post', failing)
        with pytest.raises(ai_practice.ModelError):
            ai_practice.OllamaClient('http://127.0.0.1:11434', 'qwen3:4b-instruct').chat([], ai_practice.TOOLS, 1)


def test_settings_enable_only_the_ollama_provider(monkeypatch):
    for key in ('BREAD_AI_PROVIDER', 'BREAD_AI_MODEL', 'BREAD_AI_URL', 'BREAD_AI_TIMEOUT'):
        monkeypatch.delenv(key, raising=False)
    assert ai_practice.get_client() is None
    monkeypatch.setenv('BREAD_AI_PROVIDER', 'openai')
    assert ai_practice.get_client() is None
    monkeypatch.setenv('BREAD_AI_PROVIDER', 'ollama')
    monkeypatch.setenv('BREAD_AI_URL', 'http://localhost:11434/')
    monkeypatch.setenv('BREAD_AI_TIMEOUT', 'abc')
    client = ai_practice.get_client()
    assert (client.url, client.model) == ('http://localhost:11434', 'qwen3:4b-instruct')
    assert ai_practice.model_timeout() == 60
    assert db.DB_PATH   # 설정을 읽는 동안 DB를 건드리지 않습니다.
