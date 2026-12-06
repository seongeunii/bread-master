"""SQLite 연결과 개발용 예시 데이터. 실제 베이커리 상품이 아닙니다."""
import os
import sqlite3
from pathlib import Path

DB_PATH = Path(os.environ.get('BREAD_DB_PATH', Path(__file__).parents[1] / 'bread.db'))
SEED = [
    (1, '예시 버터 크루아상', 3200, 1, 'croissant', '겹겹이 접힌 반달 모양의 예시 상품입니다.'),
    (2, '예시 초코 데니시', 3500, 1, 'danish', '초콜릿 줄무늬가 있는 사각형 예시 상품입니다.'),
    (3, '예시 통밀 식빵', 4800, 2, 'loaf', '곡물 무늬가 있는 통밀 식빵 예시입니다.'),
    (4, '예시 우유 식빵', 4500, 2, 'milk', '부드러운 흰 속살을 표현한 식빵 예시입니다.'),
    (5, '예시 소금빵', 2800, 1, 'salt', '길쭉한 모양과 소금 알갱이를 표현한 예시입니다.'),
    (6, '예시 딸기 케이크', 6500, 3, 'cake', '딸기가 올라간 조각 케이크 예시입니다.'),
    (7, '예시 에그 샌드위치', 5900, 4, 'sandwich', '달걀과 채소를 표현한 샌드위치 예시입니다.'),
    (8, '예시 치즈 샌드위치', 6200, 4, 'cheese', '치즈와 채소를 표현한 샌드위치 예시입니다.'),
    (9, '예시 버터 소금빵', 3000, 1, 'butter-salt', '버터 조각을 표시한 소금빵 예시입니다.'),
    (10, '예시 치즈 소금빵', 3300, 1, 'cheese-salt', '치즈를 올린 소금빵 예시입니다.'),
    (11, '예시 초코 크루아상', 3600, 1, 'choco-croissant', '초콜릿 줄무늬가 있는 크루아상 예시입니다.'),
    (12, '예시 아몬드 크루아상', 3800, 1, 'almond-croissant', '아몬드 조각을 올린 크루아상 예시입니다.'),
]

def connect():
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys = ON')
    return db

def initialize():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.executescript('''
        CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS products(
            id INTEGER PRIMARY KEY, name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price >= 0),
            category_id INTEGER NOT NULL REFERENCES categories(id), illustration TEXT NOT NULL,
            description TEXT NOT NULL, is_sample INTEGER NOT NULL DEFAULT 1);
        CREATE TABLE IF NOT EXISTS questions(
            id TEXT PRIMARY KEY, mode TEXT NOT NULL, product_id INTEGER NOT NULL REFERENCES products(id),
            options TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS delivery_orders(
            id TEXT PRIMARY KEY, lines TEXT NOT NULL, options TEXT NOT NULL, result TEXT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS inventory_practices(
            id TEXT PRIMARY KEY, catalog TEXT NOT NULL, saved_categories TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS answers(
            question_id TEXT PRIMARY KEY REFERENCES questions(id), selected_id INTEGER NOT NULL,
            is_correct INTEGER NOT NULL, elapsed_ms INTEGER NOT NULL,
            answered_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS users(
            id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
            display_name TEXT NOT NULL, password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS auth_sessions(
            token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expires_at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id);
        CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at);
        CREATE TABLE IF NOT EXISTS auth_attempts(
            key_hash TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS stores(
            id TEXT PRIMARY KEY, name TEXT NOT NULL, invite_code TEXT NOT NULL UNIQUE);
        CREATE TABLE IF NOT EXISTS workspace_metadata(
            store_id TEXT PRIMARY KEY REFERENCES stores(id),
            kind TEXT NOT NULL CHECK(kind IN ('personal','store')),
            owner_id TEXT UNIQUE REFERENCES users(id));
        CREATE TABLE IF NOT EXISTS workspace_selections(
            token_hash TEXT PRIMARY KEY REFERENCES auth_sessions(token_hash) ON DELETE CASCADE,
            workspace_id TEXT REFERENCES stores(id));
        CREATE TABLE IF NOT EXISTS workspace_preferences(
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            workspace_id TEXT REFERENCES stores(id));
        CREATE TABLE IF NOT EXISTS workspace_product_metadata(
            store_id TEXT NOT NULL REFERENCES stores(id), product_id INTEGER NOT NULL,
            data TEXT NOT NULL, PRIMARY KEY(store_id,product_id));
        CREATE TABLE IF NOT EXISTS store_memberships(
            user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            store_id TEXT NOT NULL REFERENCES stores(id),
            role TEXT NOT NULL CHECK(role IN ('admin', 'worker')),
            status TEXT NOT NULL CHECK(status IN ('active', 'pending')));
        CREATE INDEX IF NOT EXISTS store_memberships_requests ON store_memberships(store_id, status);
        CREATE TABLE IF NOT EXISTS store_imports(
            store_id TEXT NOT NULL REFERENCES stores(id), request_id TEXT NOT NULL,
            payload_hash TEXT NOT NULL, PRIMARY KEY(store_id,request_id));
        CREATE TABLE IF NOT EXISTS store_categories(
            store_id TEXT PRIMARY KEY REFERENCES stores(id), items TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS store_photos(
            id TEXT PRIMARY KEY, store_id TEXT NOT NULL REFERENCES stores(id), data BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS store_menus(
            store_id TEXT NOT NULL REFERENCES stores(id), product_id INTEGER NOT NULL,
            category_id INTEGER NOT NULL, pos_slot INTEGER NOT NULL, name TEXT NOT NULL,
            price INTEGER NOT NULL, illustration TEXT NOT NULL, name_group TEXT, source_url TEXT,
            PRIMARY KEY(store_id, product_id), UNIQUE(store_id, category_id, pos_slot));
        CREATE TABLE IF NOT EXISTS store_quiz_settings(
            store_id TEXT PRIMARY KEY REFERENCES stores(id), fingerprint TEXT);
        CREATE TABLE IF NOT EXISTS store_quiz_groups(
            id TEXT PRIMARY KEY, store_id TEXT NOT NULL REFERENCES stores(id),
            name TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('proposed','approved','dismissed')),
            enabled INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL DEFAULT '',
            candidate_key TEXT, deleted INTEGER NOT NULL DEFAULT 0,
            UNIQUE(store_id,candidate_key));
        CREATE TABLE IF NOT EXISTS store_quiz_group_products(
            group_id TEXT NOT NULL REFERENCES store_quiz_groups(id) ON DELETE CASCADE,
            product_id INTEGER NOT NULL, PRIMARY KEY(group_id,product_id));
        CREATE TABLE IF NOT EXISTS store_exercises(
            id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            store_id TEXT NOT NULL REFERENCES stores(id), mode TEXT NOT NULL, snapshot TEXT,
            correct INTEGER, completed_at TEXT);
        CREATE INDEX IF NOT EXISTS store_exercises_progress ON store_exercises(store_id,user_id);
        CREATE TABLE IF NOT EXISTS assessments(
            id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            store_id TEXT NOT NULL REFERENCES stores(id), policy_version TEXT NOT NULL,
            started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, submitted_at TEXT,
            result TEXT);
        CREATE UNIQUE INDEX IF NOT EXISTS assessments_active
            ON assessments(store_id,user_id) WHERE submitted_at IS NULL;
        CREATE INDEX IF NOT EXISTS assessments_history ON assessments(store_id,user_id,submitted_at);
        CREATE TABLE IF NOT EXISTS assessment_questions(
            id TEXT PRIMARY KEY, assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
            position INTEGER NOT NULL, question TEXT NOT NULL, correct_id INTEGER NOT NULL,
            selected_id INTEGER, UNIQUE(assessment_id,position));
        CREATE TABLE IF NOT EXISTS product_notes(
            store_id TEXT NOT NULL REFERENCES stores(id), product_id INTEGER NOT NULL,
            note TEXT NOT NULL, source TEXT NOT NULL,
            updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY(store_id,product_id));
        CREATE TABLE IF NOT EXISTS ai_practice_requests(
            id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            store_id TEXT NOT NULL REFERENCES stores(id), message TEXT NOT NULL,
            status TEXT NOT NULL, candidate_ids TEXT NOT NULL, proposed_ids TEXT NOT NULL,
            trace TEXT NOT NULL, model TEXT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        CREATE INDEX IF NOT EXISTS ai_practice_requests_owner ON ai_practice_requests(store_id,user_id);
        CREATE TABLE IF NOT EXISTS ai_practice_sessions(
            id TEXT PRIMARY KEY,
            request_id TEXT NOT NULL REFERENCES ai_practice_requests(id) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            store_id TEXT NOT NULL REFERENCES stores(id), product_ids TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
        CREATE TABLE IF NOT EXISTS ai_practice_questions(
            session_id TEXT NOT NULL REFERENCES ai_practice_sessions(id) ON DELETE CASCADE,
            position INTEGER NOT NULL,
            exercise_id TEXT NOT NULL REFERENCES store_exercises(id) ON DELETE CASCADE,
            PRIMARY KEY(session_id,position));

        ''')
        # 기존 개발 DB를 삭제하지 않고 컬럼을 추가합니다.
        for table, column, definition in [('store_menus', 'source_url', 'TEXT'), ('products', 'name_group', 'TEXT'), ('questions', 'correct_answer_id', 'INTEGER'), ('products', 'source_url', 'TEXT'), ('products', 'price_known', 'INTEGER NOT NULL DEFAULT 1')]:
            columns = {row['name'] for row in db.execute(f'PRAGMA table_info({table})')}
            if column not in columns:
                db.execute(f'ALTER TABLE {table} ADD COLUMN {column} {definition}')
        db.executemany('INSERT OR IGNORE INTO categories VALUES (?, ?)',
                       [(1, '페이스트리'), (2, '식빵'), (3, '케이크'), (4, '샌드위치')])
        db.executemany('INSERT OR IGNORE INTO products(id,name,price,category_id,illustration,description) VALUES(?,?,?,?,?,?)', SEED)
        for group, ids in [('croissant', (1, 11, 12)), ('salt', (5, 9, 10)), ('loaf', (3, 4)), ('sandwich', (7, 8))]:
            db.executemany('UPDATE products SET name_group=? WHERE id=? AND is_sample=1', [(group, id) for id in ids])

        from .workspaces import migrate_legacy_workspaces
        migrate_legacy_workspaces(db)
        from .quiz_groups import initialize_store_groups
        for row in db.execute('SELECT id FROM stores').fetchall():
            initialize_store_groups(db, row['id'])
