import os
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any


BACKEND_DIR = Path(__file__).resolve().parent
DEFAULT_DATABASE_PATH = BACKEND_DIR / "data" / "app.db"


def get_database_path() -> Path:
    configured_path = os.getenv("DATABASE_PATH", "").strip()
    if not configured_path:
        return DEFAULT_DATABASE_PATH

    database_path = Path(configured_path).expanduser()
    if not database_path.is_absolute():
        database_path = BACKEND_DIR / database_path
    return database_path.resolve()

@contextmanager
def get_connection() -> Iterator[sqlite3.Connection]:
    database_path = get_database_path()
    database_path.parent.mkdir(parents=True, exist_ok=True)

    connection = sqlite3.connect(database_path, timeout=10)
    try:
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        connection.execute("PRAGMA journal_mode = WAL")
        connection.execute("PRAGMA busy_timeout = 10000")
        with connection:
            yield connection
    finally:
        connection.close()


def init_database() -> None:
    with get_connection() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS analysis_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                text TEXT NOT NULL,
                score REAL NOT NULL CHECK (score >= 0 AND score <= 1),
                label TEXT NOT NULL,
                pinyin TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        columns = {row["name"] for row in connection.execute("PRAGMA table_info(analysis_history)")}
        if "session_id" not in columns:
            # 保留旧记录，但不能把归属未知的记录分配给新访客。
            connection.execute("ALTER TABLE analysis_history ADD COLUMN session_id TEXT")
        connection.execute(
            "CREATE INDEX IF NOT EXISTS idx_history_session_created "
            "ON analysis_history(session_id, created_at)"
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS love_quiz_answers (
                question_id TEXT PRIMARY KEY,
                question TEXT NOT NULL,
                answer_type TEXT NOT NULL,
                answer TEXT NOT NULL,
                option_index INTEGER,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS love_selfies (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )


def insert_analysis(session_id: str, record: dict[str, Any]) -> int:
    with get_connection() as connection:
        cursor = connection.execute(
            """
            INSERT INTO analysis_history (
                session_id,
                text,
                score,
                label,
                pinyin,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                session_id,
                record["text"],
                record["score"],
                record["label"],
                record["pinyin"],
                record["created_at"],
            ),
        )
        return int(cursor.lastrowid)


def list_analyses(session_id: str, limit: int = 10) -> list[dict[str, Any]]:
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT id, text, score, label, pinyin, created_at
            FROM analysis_history
            WHERE session_id = ?
            ORDER BY created_at DESC, id DESC
            LIMIT ?
            """,
            (session_id, limit),
        ).fetchall()
    return [dict(row) for row in rows]


def upsert_love_answer(
    question_id: str,
    question: str,
    answer_type: str,
    answer: str,
    timestamp: str,
    option_index: int | None = None,
) -> dict[str, Any]:
    with get_connection() as connection:
        connection.execute(
            """
            INSERT INTO love_quiz_answers (
                question_id,
                question,
                answer_type,
                answer,
                option_index,
                created_at,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(question_id) DO UPDATE SET
                question = excluded.question,
                answer_type = excluded.answer_type,
                answer = excluded.answer,
                option_index = excluded.option_index,
                updated_at = excluded.updated_at
            """,
            (
                question_id,
                question,
                answer_type,
                answer,
                option_index,
                timestamp,
                timestamp,
            ),
        )
        row = connection.execute(
            """
            SELECT question_id, question, answer_type, answer, option_index, created_at, updated_at
            FROM love_quiz_answers
            WHERE question_id = ?
            """,
            (question_id,),
        ).fetchone()
    return dict(row)


def list_love_answers() -> list[dict[str, Any]]:
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT question_id, question, answer_type, answer, option_index, created_at, updated_at
            FROM love_quiz_answers
            ORDER BY created_at ASC, question_id ASC
            """
        ).fetchall()
    return [dict(row) for row in rows]


def list_love_selfies(limit: int = 3) -> list[dict[str, Any]]:
    with get_connection() as connection:
        rows = connection.execute(
            """
            SELECT id, filename, created_at
            FROM (
                SELECT id, filename, created_at
                FROM love_selfies
                ORDER BY id DESC
                LIMIT ?
            )
            ORDER BY id ASC
            """,
            (limit,),
        ).fetchall()
    return [dict(row) for row in rows]


def insert_love_selfie(
    filename: str,
    created_at: str,
    max_keep: int = 3,
) -> tuple[dict[str, Any], list[str]]:
    with get_connection() as connection:
        cursor = connection.execute(
            """
            INSERT INTO love_selfies (filename, created_at)
            VALUES (?, ?)
            """,
            (filename, created_at),
        )
        new_id = int(cursor.lastrowid)
        stale_rows = connection.execute(
            """
            SELECT id, filename
            FROM love_selfies
            ORDER BY id DESC
            LIMIT -1 OFFSET ?
            """,
            (max_keep,),
        ).fetchall()
        evicted_files = [row["filename"] for row in stale_rows]
        if stale_rows:
            stale_ids = [(row["id"],) for row in stale_rows]
            connection.executemany("DELETE FROM love_selfies WHERE id = ?", stale_ids)

        row = connection.execute(
            "SELECT id, filename, created_at FROM love_selfies WHERE id = ?",
            (new_id,),
        ).fetchone()
    return dict(row), evicted_files


def delete_love_selfie(selfie_id: int) -> str | None:
    with get_connection() as connection:
        row = connection.execute(
            "SELECT filename FROM love_selfies WHERE id = ?",
            (selfie_id,),
        ).fetchone()
        if not row:
            return None
        connection.execute("DELETE FROM love_selfies WHERE id = ?", (selfie_id,))
    return str(row["filename"])
