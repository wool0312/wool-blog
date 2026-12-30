import os
import hmac
import json
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, Query, Request, Response, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pypinyin import lazy_pinyin, Style
from pydantic import BaseModel, Field, field_validator
from snownlp import SnowNLP

from backend.database import (
    init_database,
    insert_analysis,
    list_analyses,
    list_love_answers,
    upsert_love_answer,
)
import uuid

load_dotenv(Path(__file__).parent / ".env")

def get_cors_origins() -> list[str]:
    configured_origins = os.getenv(
        "ALLOWED_ORIGINS",
        "",
    )
    return [origin.strip() 
            for origin in configured_origins.split(",") 
            if origin.strip()
    ]


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_database()
    yield


app = FastAPI(title="Zero to Tech API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
    allow_credentials=True,
)

def get_session_id(request: Request, response: Response) -> str:
    sid = request.cookies.get("session_id")      # 先看有没有纸条
    if not sid:                                  # 第一次来，没有——发一张
        sid = uuid.uuid4().hex                    # 一串随机、不重复的 id
        response.set_cookie(
            "session_id", sid,
            httponly=True, samesite="lax",
            max_age=60 * 60 * 24 * 30,            # 记 30 天
        )
    return sid

class AnalyzeRequest(BaseModel):
    text: str = Field(max_length=5000)

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("文本内容不能为空")
        return value


class LoveAnswerRequest(BaseModel):
    question_id: str = Field(min_length=1, max_length=120)
    question: str = Field(default="", max_length=500)
    answer_type: Literal["open", "poll", "choice"] = "open"
    answer: str = Field(max_length=2000)
    option_index: int | None = Field(default=None, ge=0)

    @field_validator("question_id")
    @classmethod
    def validate_question_id(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("题目标识不能为空")
        return value

    @field_validator("answer")
    @classmethod
    def validate_answer(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("回答内容不能为空")
        return value


def score_label(score: float) -> str:
    if score >= 0.7:
        return "偏积极"
    elif score <= 0.3:
        return "偏消极"
    else:
        return "中性"

LOVE_DATA_DIR = (Path(__file__).resolve().parent / "data" / "love").resolve()
LOVE_META_PATH = LOVE_DATA_DIR / "meta.json"
LOVE_FOOTPRINTS_DIR = LOVE_DATA_DIR / "footprints"
LOVE_COOKIE_NAME = "love_token"

# 可扩展的文字实验室趣味彩蛋规则（按顺序匹配）
KEYWORD_EASTER_EGGS = [
    {
        "type": "new_year_sheep",
        "keywords": ("新年快乐", "元旦快乐", "新年好", "happy new year"),
        "lines": [
            "新年快乐呀！🎆",
            "等等……今天还是什么日子呀？",
        ],
    },
    {
        "type": "piggy_tease",
        "keywords": ("猪猪",),
        "lines": [
            "你才是猪猪！🐷",
            "快想想口令是什么～",
        ],
    },
]


def _detect_keyword_easter_egg(text: str) -> dict | None:
    normalized = text.strip().lower()
    for rule in KEYWORD_EASTER_EGGS:
        if any(kw in normalized for kw in rule["keywords"]):
            return {
                "easter_egg_type": rule["type"],
                "egg_lines": list(rule["lines"]),
            }
    return None

def _get_love_secret(key: str) -> str:
    return os.getenv(key, "").strip()

def _is_love_unlocked(request: Request) -> bool:
    expected = _get_love_secret("LOVE_ACCESS_TOKEN")
    token = request.cookies.get(LOVE_COOKIE_NAME, "")
    return bool(expected and token and hmac.compare_digest(token.encode("utf-8"), expected.encode("utf-8")))

@app.post("/api/analyze")
def analyze(req: AnalyzeRequest, request: Request, response: Response):
    sid = get_session_id(request, response)
    text = req.text

    # --- 新增：暗号彩蛋拦截 ---
    passphrase = _get_love_secret("LOVE_PASSPHRASE")
    access_token = _get_love_secret("LOVE_ACCESS_TOKEN")
    if passphrase and access_token and hmac.compare_digest(text.encode("utf-8"), passphrase.encode("utf-8")):
        response.set_cookie(
            LOVE_COOKIE_NAME,
            access_token,
            httponly=True,
            samesite="lax",
            max_age=60 * 60 * 24 * 30,
        )
        return {
            "text": text,
            "score": 1.0,
            "label": "偏爱溢出 10000%",
            "pinyin": " ".join(lazy_pinyin(text, style=Style.TONE)),
            "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "easter_egg": True,
            "egg_message": "检测到专属暗号，秘密空间已为你开启",
            "unlock_path": "/love",
        }
    # --- 彩蛋拦截结束，下面保持原有逻辑不变 ---

    score = round(SnowNLP(text).sentiments, 2)
    result = {
        "text": text,
        "score": score,
        "label": score_label(score),
        "pinyin": " ".join(lazy_pinyin(text, style=Style.TONE)),
        "created_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    }
    insert_analysis(sid, result)          # 存的时候盖上这个会话的记号
    keyword_egg = _detect_keyword_easter_egg(text)
    if keyword_egg:
        result.update(keyword_egg)
    return result                     # ← 正常返回，命中彩蛋时附带 easter_egg_type

@app.get("/api/history")
def history(request: Request, response: Response, limit: int = Query(default=10, ge=1, le=100)):
    sid = get_session_id(request, response)
    return list_analyses(sid, limit)    # 只回这个会话自己的

def _load_love_content() -> dict:
    meta = json.loads(LOVE_META_PATH.read_text(encoding="utf-8"))
    footprints = []
    if LOVE_FOOTPRINTS_DIR.is_dir():
        for stop_dir in sorted(LOVE_FOOTPRINTS_DIR.iterdir(), key=lambda p: p.name):
            if not stop_dir.is_dir() or stop_dir.name.startswith((".", "_")):
                continue
            stop_meta_path = stop_dir / "meta.json"
            if not stop_meta_path.is_file():
                continue
            stop = json.loads(stop_meta_path.read_text(encoding="utf-8"))
            photos = []
            for photo in stop.get("photos", []):
                item = dict(photo)
                fname = item.get("filename", "")
                if fname and "/" not in fname:
                    item["filename"] = f"footprints/{stop_dir.name}/{fname}"
                photos.append(item)
            stop["photos"] = photos
            footprints.append(stop)
    meta["footprints"] = footprints
    return meta

@app.get("/api/love/content")
def love_content(request: Request):
    if not _is_love_unlocked(request):
        raise HTTPException(status_code=401, detail="请先在文字实验室输入专属暗号")
    if not LOVE_META_PATH.exists():
        raise HTTPException(status_code=404, detail="纪念页内容尚未配置")
    return _load_love_content()


@app.get("/api/love/answers")
def love_answers(request: Request):
    if not _is_love_unlocked(request):
        raise HTTPException(status_code=401, detail="请先在文字实验室输入专属暗号")
    return list_love_answers()


@app.post("/api/love/answers")
def save_love_answer(req: LoveAnswerRequest, request: Request):
    if not _is_love_unlocked(request):
        raise HTTPException(status_code=401, detail="请先在文字实验室输入专属暗号")
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    return upsert_love_answer(
        question_id=req.question_id,
        question=req.question.strip(),
        answer_type=req.answer_type,
        answer=req.answer,
        timestamp=now,
        option_index=req.option_index,
    )

@app.get("/api/love/media/{filepath:path}")
def love_media(filepath: str, request: Request):
    if not _is_love_unlocked(request):
        raise HTTPException(status_code=401, detail="请先在文字实验室输入专属暗号")

    # 校验最终路径仍在 love 目录内且不允许通过媒体接口读取 json 配置，防止路径穿越
    file_path = (LOVE_DATA_DIR / filepath).resolve()
    if (
        not file_path.is_relative_to(LOVE_DATA_DIR)
        or not file_path.is_file()
        or file_path.suffix.lower() == ".json"
    ):
        raise HTTPException(status_code=404, detail="媒体文件不存在")

    return FileResponse(file_path)


@app.get("/api/health")
def health():
    return {"status": "ok"}
