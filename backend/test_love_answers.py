import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.main import app


class LoveQuizAnswersTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "love_answers.db"
        self.selfies_dir = Path(self.temp.name) / "selfies"
        env = patch.dict(
            os.environ,
            {
                "DATABASE_PATH": str(self.path),
                "LOVE_SELFIES_DIR": str(self.selfies_dir),
                "LOVE_PASSPHRASE": "secret-pass",
                "LOVE_ACCESS_TOKEN": "secret-token",
            },
        )
        env.start()
        self.addCleanup(env.stop)

    def test_requires_love_unlock_cookie(self):
        with TestClient(app) as client:
            self.assertEqual(client.get("/api/love/answers").status_code, 401)
            res = client.post(
                "/api/love/answers",
                json={
                    "question_id": "open-1",
                    "question": "今年最难忘的瞬间？",
                    "answer_type": "open",
                    "answer": "在海边看日落",
                },
            )
            self.assertEqual(res.status_code, 401)

    def test_save_list_and_upsert_answers(self):
        with TestClient(app) as client:
            client.cookies.set("love_token", "secret-token")

            self.assertEqual(client.get("/api/love/answers").json(), [])

            # 保存自由填空开放题
            r1 = client.post(
                "/api/love/answers",
                json={
                    "question_id": "best-moment",
                    "question": "今年最难忘的瞬间是什么？",
                    "answer_type": "open",
                    "answer": "  在大阪一起看夺冠那晚  ",
                },
            )
            self.assertEqual(r1.status_code, 200)
            body1 = r1.json()
            self.assertEqual(body1["question_id"], "best-moment")
            self.assertEqual(body1["answer"], "在大阪一起看夺冠那晚")
            self.assertEqual(body1["answer_type"], "open")
            self.assertIsNone(body1["option_index"])
            created_at = body1["created_at"]

            # 保存偏爱选择题
            r2 = client.post(
                "/api/love/answers",
                json={
                    "question_id": "next-trip",
                    "question": "明年最想先去哪？",
                    "answer_type": "poll",
                    "answer": "去海边发呆看日落",
                    "option_index": 0,
                },
            )
            self.assertEqual(r2.status_code, 200)
            self.assertEqual(r2.json()["option_index"], 0)

            # 修改同一道开放题（upsert 覆盖原答案但保留 created_at）
            r3 = client.post(
                "/api/love/answers",
                json={
                    "question_id": "best-moment",
                    "question": "今年最难忘的瞬间是什么？",
                    "answer_type": "open",
                    "answer": "在大阪一起看夺冠，还有回程那晚的夜宵",
                },
            )
            self.assertEqual(r3.status_code, 200)
            self.assertEqual(r3.json()["created_at"], created_at)
            self.assertEqual(r3.json()["answer"], "在大阪一起看夺冠，还有回程那晚的夜宵")

            # 查询全部已保存答案
            saved = client.get("/api/love/answers").json()
            self.assertEqual(len(saved), 2)
            by_id = {row["question_id"]: row for row in saved}
            self.assertEqual(by_id["best-moment"]["answer"], "在大阪一起看夺冠，还有回程那晚的夜宵")
            self.assertEqual(by_id["next-trip"]["option_index"], 0)

            # 空白回答被校验拒绝
            r_empty = client.post(
                "/api/love/answers",
                json={
                    "question_id": "best-moment",
                    "question": "今年最难忘的瞬间是什么？",
                    "answer_type": "open",
                    "answer": "   ",
                },
            )
            self.assertEqual(r_empty.status_code, 422)

    def test_new_year_keyword_easter_egg(self):
        with TestClient(app) as client:
            res = client.post("/api/analyze", json={"text": "宝宝新年快乐呀！"})
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertEqual(body["easter_egg_type"], "new_year_sheep")
            self.assertEqual(len(body["egg_lines"]), 2)
            self.assertNotIn("easter_egg", body)

            normal = client.post("/api/analyze", json={"text": "今天天气真不错"})
            self.assertEqual(normal.status_code, 200)
            self.assertNotIn("easter_egg_type", normal.json())

    def test_piggy_keyword_easter_egg(self):
        with TestClient(app) as client:
            res = client.post("/api/analyze", json={"text": "你是小猪猪吗"})
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertEqual(body["easter_egg_type"], "piggy_tease")
            self.assertEqual(body["egg_lines"], ["你才是猪猪！🐷", "快想想口令是什么～"])
            self.assertNotIn("easter_egg", body)

    def test_love_media_serves_bgm_new_with_auth(self):
        with TestClient(app) as client:
            unauth = client.get("/api/love/media/audio/bgm-new.mp3")
            self.assertEqual(unauth.status_code, 401)

            client.cookies.set("love_token", "secret-token")
            bgm_path = Path(__file__).resolve().parent / "data" / "love" / "audio" / "bgm-new.mp3"
            if bgm_path.is_file():
                res = client.get("/api/love/media/audio/bgm-new.mp3")
                self.assertEqual(res.status_code, 200)
                self.assertIn("audio", res.headers.get("content-type", ""))

    def test_selfie_upload_keeps_latest_three_and_evicts_oldest(self):
        with TestClient(app) as client:
            self.assertEqual(client.get("/api/love/selfies").status_code, 401)
            unauth_post = client.post(
                "/api/love/selfies",
                files={"file": ("a.jpg", b"\xff\xd8\xff\xe0fake1", "image/jpeg")},
            )
            self.assertEqual(unauth_post.status_code, 401)

            client.cookies.set("love_token", "secret-token")
            self.assertEqual(client.get("/api/love/selfies").json(), [])

            uploaded = []
            for idx in range(4):
                res = client.post(
                    "/api/love/selfies",
                    files={"file": (f"p{idx}.jpg", f"jpeg-{idx}".encode(), "image/jpeg")},
                )
                self.assertEqual(res.status_code, 200)
                body = res.json()
                uploaded.append(body["selfie"]["filename"])
                self.assertEqual(len(body["selfies"]), min(idx + 1, 3))

            current = client.get("/api/love/selfies").json()
            self.assertEqual([item["filename"] for item in current], uploaded[1:])

            # 第 1 张最旧照片已从磁盘清除，返回 404；最新 3 张均可正常读取
            self.assertEqual(client.get(f"/api/love/media/{uploaded[0]}").status_code, 404)
            for fname in uploaded[1:]:
                media_res = client.get(f"/api/love/media/{fname}")
                self.assertEqual(media_res.status_code, 200)

            # 删除中间一张照片，确认数据库与磁盘同步清除
            target = current[1]
            del_res = client.delete(f"/api/love/selfies/{target['id']}")
            self.assertEqual(del_res.status_code, 200)
            remaining = del_res.json()["selfies"]
            self.assertEqual(len(remaining), 2)
            self.assertNotIn(target["filename"], [item["filename"] for item in remaining])
            self.assertEqual(client.get(f"/api/love/media/{target['filename']}").status_code, 404)
            # 重复删除返回 404
            self.assertEqual(client.delete(f"/api/love/selfies/{target['id']}").status_code, 404)

        with TestClient(app) as unauth_client:
            self.assertEqual(unauth_client.delete("/api/love/selfies/1").status_code, 401)


if __name__ == "__main__":
    unittest.main()
