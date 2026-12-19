"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";

const LoveMap = dynamic(() => import("./LoveMap.jsx"), { ssr: false });

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "";

function PolaroidCard({ photo }) {
  const [flipped, setFlipped] = useState(false);
  const imgUrl = `${API}/api/love/media/${encodeURIComponent(photo.filename)}`;

  return (
    <div
      onClick={() => setFlipped((f) => !f)}
      style={{
        width: "280px",
        height: "360px",
        perspective: "1000px",
        cursor: "pointer",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          height: "100%",
          transition: "transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)",
          transformStyle: "preserve-3d",
          transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)",
        }}
      >
        {/* 正面：拍立得相框 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            background: "#ffffff",
            borderRadius: "8px",
            padding: "12px 12px 20px",
            boxShadow: "0 12px 28px rgba(159, 18, 57, 0.14)",
            display: "flex",
            flexDirection: "column",
            boxSizing: "border-box",
          }}
        >
          <div
            style={{
              flex: 1,
              borderRadius: "4px",
              overflow: "hidden",
              background: "#fce7f3",
            }}
          >
            <img
              src={imgUrl}
              alt={photo.caption}
              loading="lazy"
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                display: "block",
              }}
            />
          </div>
          <div style={{ marginTop: "12px", textAlign: "left" }}>
            <div style={{ fontSize: "14px", fontWeight: 600, color: "#4c0519" }}>
              {photo.caption}
            </div>
            <div
              style={{
                marginTop: "4px",
                display: "flex",
                justifyContent: "space-between",
                fontSize: "12px",
                color: "#9f1239",
                opacity: 0.75,
              }}
            >
              <span>{photo.date}</span>
              <span>点击翻转 ↻</span>
            </div>
          </div>
        </div>

        {/* 背面：拍摄独白 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
            background: "#fffafb",
            border: "1px solid #fecdd3",
            borderRadius: "8px",
            padding: "24px 20px",
            boxShadow: "0 12px 28px rgba(159, 18, 57, 0.14)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            boxSizing: "border-box",
            textAlign: "left",
          }}
        >
          <div>
            <p style={{ margin: 0, fontSize: "12px", color: "#e11d48", fontWeight: 700 }}>
              {photo.date} · {photo.location}
            </p>
            <p
              style={{
                marginTop: "16px",
                lineHeight: 1.85,
                fontSize: "15px",
                color: "#4c0519",
              }}
            >
              {photo.note}
            </p>
          </div>
          <span style={{ fontSize: "12px", color: "#9f1239", opacity: 0.7, textAlign: "right" }}>
            再次点击翻回正面 ↺
          </span>
        </div>
      </div>
    </div>
  );
}

export default function LoveView() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading");
  const [answers, setAnswers] = useState({});
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef(null);
  const statsRef = useRef(null);

  useEffect(() => {
    async function loadContent() {
      try {
        const res = await fetch(`${API}/api/love/content`, {
          credentials: "include",
          cache: "no-store",
        });
        if (res.status === 401) {
          setStatus("locked");
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        setData(json);
        setStatus("ready");
      } catch {
        setStatus("error");
      }
    }
    loadContent();
  }, []);

  async function toggleBgm() {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  }

  async function handleStartJourney() {
    if (audioRef.current && !playing) {
      try {
        await audioRef.current.play();
        setPlaying(true);
      } catch {
        // 浏览器拦截时忽略，用户仍可点右上角按钮开启
      }
    }
    statsRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  if (status === "loading") {
    return (
      <main style={centerPageStyle}>
        <p style={{ color: "#9d174d", fontSize: "16px" }}>正在打开秘密空间…</p>
      </main>
    );
  }

  if (status === "locked") {
    return (
      <main style={centerPageStyle}>
        <div style={cardStyle}>
          <p style={{ fontSize: "28px", margin: "0 0 8px" }}>🔒</p>
          <h2 style={{ margin: "0 0 8px", color: "#881337" }}>这里藏着一个秘密</h2>
          <p style={{ margin: "0 0 20px", color: "#6b7280", fontSize: "14px" }}>
            请先去文字实验室输入我们的专属暗号，才能解锁这扇门。
          </p>
          <Link href="/text-lab" style={buttonStyle}>
            去输入暗号
          </Link>
        </div>
      </main>
    );
  }

  if (status === "error" || !data) {
    return (
      <main style={centerPageStyle}>
        <p style={{ color: "#6b7280" }}>内容加载失败，请稍后刷新重试。</p>
      </main>
    );
  }

  const bgmUrl = data.bgm?.filename
    ? `${API}/api/love/media/${encodeURIComponent(data.bgm.filename)}`
    : "";

  return (
    <main
      style={{
        height: "100dvh",
        overflowY: "auto",
        scrollSnapType: "y mandatory",
        background: "linear-gradient(180deg, #fff1f2 0%, #ffe4e6 50%, #fdf2f8 100%)",
        color: "#4c0519",
        position: "relative",
      }}
    >
      {/* 右上角悬浮 BGM 按钮 */}
      {bgmUrl && (
        <>
          <audio ref={audioRef} src={bgmUrl} loop preload="none" />
          <button
            type="button"
            onClick={toggleBgm}
            aria-label={playing ? "暂停背景音乐" : "播放背景音乐"}
            title={data.bgm?.title || "背景音乐"}
            style={{
              position: "fixed",
              top: "16px",
              right: "16px",
              zIndex: 50,
              padding: "8px 14px",
              borderRadius: "999px",
              border: "1px solid #fda4af",
              background: "rgba(255, 255, 255, 0.88)",
              backdropFilter: "blur(8px)",
              color: "#9f1239",
              fontSize: "13px",
              fontWeight: 600,
              cursor: "pointer",
              boxShadow: "0 4px 12px rgba(159, 18, 57, 0.12)",
            }}
          >
            {playing ? "🎵 播放中" : "🔇 开启音乐"}
          </button>
        </>
      )}

      {/* 第 1 页：封面 */}
      <section style={slideStyle}>
        <p style={kickerStyle}>ANNIVERSARY</p>
        <h1 style={{ fontSize: "32px", margin: "8px 0 12px", textAlign: "center" }}>
          {data.title}
        </h1>
        <p style={{ color: "#9f1239", margin: "0 0 32px" }}>
          Since {data.start_date}
        </p>
        <button
          type="button"
          onClick={handleStartJourney}
          style={{ ...buttonStyle, border: "none", cursor: "pointer" }}
        >
          开启这一年的回忆 ↓
        </button>
      </section>

      {/* 第 2 页：数据回忆 */}
      <section ref={statsRef} style={slideStyle}>
        <p style={kickerStyle}>OUR NUMBERS</p>
        <h2 style={{ margin: "0 0 24px" }}>这一年的足迹</h2>
        <div style={{ width: "100%", maxWidth: "360px", display: "grid", gap: "14px" }}>
          {(data.stats || []).map((item, idx) => (
            <div key={idx} style={cardStyle}>
              <div style={{ fontSize: "13px", color: "#9f1239" }}>{item.label}</div>
              <div style={{ fontSize: "26px", fontWeight: 700, marginTop: "4px" }}>
                {item.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 第 3 页：拍立得翻转照片墙（支持左右滑动） */}
      {data.photos?.length > 0 && (
        <section style={slideStyle}>
          <p style={kickerStyle}>POLAROID MEMORIES</p>
          <h2 style={{ margin: "0 0 6px" }}>定格的瞬间</h2>
          <p style={{ margin: "0 0 24px", fontSize: "13px", color: "#9f1239", opacity: 0.8 }}>
            左右滑动浏览，点击照片查看背后的故事
          </p>
          <div
            style={{
              width: "100%",
              maxWidth: "420px",
              display: "flex",
              gap: "20px",
              overflowX: "auto",
              padding: "8px 20px 20px",
              boxSizing: "border-box",
              scrollSnapType: "x mandatory",
            }}
          >
            {data.photos.map((photo, idx) => (
              <div key={idx} style={{ scrollSnapAlign: "center" }}>
                <PolaroidCard photo={photo} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 时空足迹互动地图 */}
      {data.footprints?.length > 0 && (
        <section style={slideStyle}>
          <p style={kickerStyle}>OUR FOOTPRINTS</p>
          <h2 style={{ margin: "0 0 6px" }}>时空足迹</h2>
          <p style={{ margin: "0 0 18px", fontSize: "13px", color: "#9f1239", opacity: 0.8 }}>
            点击地图上的坐标或城市，重温那一天的回忆
          </p>
          <LoveMap footprints={data.footprints} />
        </section>
      )}

      {/* 第 4 页：默契小问答 */}
      {(data.quiz || []).map((q, qIdx) => {
        const picked = answers[qIdx];
        const isAnswered = picked !== undefined;
        const isRight = picked === q.answer_index;
        return (
          <section key={qIdx} style={slideStyle}>
            <p style={kickerStyle}>QUIZ {qIdx + 1}</p>
            <h2 style={{ margin: "0 0 20px", textAlign: "center", maxWidth: "360px" }}>
              {q.question}
            </h2>
            <div style={{ width: "100%", maxWidth: "360px", display: "grid", gap: "10px" }}>
              {q.options.map((opt, oIdx) => (
                <button
                  key={oIdx}
                  type="button"
                  onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                  style={{
                    padding: "12px 16px",
                    borderRadius: "12px",
                    border: picked === oIdx ? "2px solid #e11d48" : "1px solid #fecdd3",
                    background: picked === oIdx ? "#fff1f2" : "#ffffff",
                    color: "#4c0519",
                    fontSize: "15px",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  {opt}
                </button>
              ))}
            </div>
            {isAnswered && (
              <p
                style={{
                  marginTop: "18px",
                  maxWidth: "360px",
                  textAlign: "center",
                  color: isRight ? "#15803d" : "#be123c",
                  fontWeight: 600,
                }}
              >
                {isRight ? q.right_reply : q.wrong_reply}
              </p>
            )}
          </section>
        );
      })}

      {/* 第 5 页：结尾情书 + 电子票根 */}
      <section style={slideStyle}>
        <div style={{ ...cardStyle, width: "100%", maxWidth: "380px", textAlign: "left" }}>
          <p style={{ fontWeight: 700, marginTop: 0 }}>{data.letter?.greeting}</p>
          {(data.letter?.paragraphs || []).map((p, idx) => (
            <p key={idx} style={{ lineHeight: 1.8, fontSize: "15px", margin: "10px 0" }}>
              {p}
            </p>
          ))}
          <p style={{ textAlign: "right", fontWeight: 600, marginTop: "20px" }}>
            —— {data.letter?.signature}
          </p>
          <div
            style={{
              marginTop: "20px",
              paddingTop: "14px",
              borderTop: "1px dashed #fda4af",
              display: "flex",
              justifyContent: "space-between",
              fontSize: "12px",
              color: "#9f1239",
            }}
          >
            <span>一周年纪念电子票根</span>
            <span>{data.letter?.ticket_no}</span>
          </div>
        </div>
      </section>
    </main>
  );
}

const centerPageStyle = {
  minHeight: "100dvh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "24px",
  background: "#fff1f2",
};

const slideStyle = {
  minHeight: "100dvh",
  scrollSnapAlign: "start",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  padding: "32px 20px",
  boxSizing: "border-box",
};

const cardStyle = {
  background: "rgba(255, 255, 255, 0.88)",
  borderRadius: "16px",
  padding: "20px",
  boxShadow: "0 8px 24px rgba(159, 18, 57, 0.08)",
  textAlign: "center",
};

const kickerStyle = {
  fontSize: "12px",
  letterSpacing: "0.2em",
  color: "#e11d48",
  margin: "0 0 8px",
  fontWeight: 700,
};

const buttonStyle = {
  display: "inline-block",
  padding: "10px 22px",
  borderRadius: "999px",
  background: "#e11d48",
  color: "#fff",
  textDecoration: "none",
  fontWeight: 600,
  fontSize: "14px",
};