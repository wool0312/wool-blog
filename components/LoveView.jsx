"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { animate, stagger } from "animejs";
import "../css/love.css";
import FloatingHearts from "./FloatingHearts.jsx";

const LoveMap = dynamic(() => import("./LoveMap.jsx"), { ssr: false });

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "";

export default function LoveView() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading");
  const [answers, setAnswers] = useState({});
  const [playing, setPlaying] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);

  const mainRef = useRef(null);
  const audioRef = useRef(null);
  const animatedSetRef = useRef(new Set());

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

  // 监听每一屏进入视口：更新右侧进度点 + 触发 animejs 交错入场动效
  useEffect(() => {
    if (status !== "ready" || !mainRef.current) return;

    const slides = Array.from(mainRef.current.querySelectorAll("[data-slide]"));
    if (slides.length === 0) return;

    function runEnterAnimation(slideEl, index) {
      if (animatedSetRef.current.has(index)) return;
      animatedSetRef.current.add(index);

      const targets = slideEl.querySelectorAll("[data-anim]");
      if (targets.length === 0) return;

      const isLetter = slideEl.dataset.slide === "letter";
      animate(targets, {
        opacity: [0, 1],
        translateY: [isLetter ? 14 : 22, 0],
        duration: isLetter ? 850 : 700,
        delay: stagger(isLetter ? 240 : 110),
        ease: "outCubic",
      });
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.dataset.slideIndex);
            setActiveSlide(idx);
            runEnterAnimation(entry.target, idx);
          }
        });
      },
      { root: mainRef.current, threshold: 0.55 }
    );

    slides.forEach((el) => observer.observe(el));
    // 首屏立刻播放入场动画
    runEnterAnimation(slides[0], 0);

    return () => observer.disconnect();
  }, [status, data]);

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

  function scrollToSlide(index) {
    const target = mainRef.current?.querySelector(`[data-slide-index="${index}"]`);
    target?.scrollIntoView({ behavior: "smooth" });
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
    scrollToSlide(1);
  }

  if (status === "loading") {
    return (
      <main className="love-center">
        <p className="love-serif" style={{ color: "#9d174d", fontSize: "16px" }}>
          正在打开秘密空间…
        </p>
      </main>
    );
  }

  if (status === "locked") {
    return (
      <main className="love-center">
        <div className="love-lock-card">
          <p style={{ fontSize: "30px", margin: "0 0 10px" }}>🔒</p>
          <h2 className="love-serif" style={{ margin: "0 0 10px", color: "#881337" }}>
            这里藏着一个秘密
          </h2>
          <p style={{ margin: "0 0 24px", color: "#6b7280", fontSize: "14px", lineHeight: 1.6 }}>
            请先去文字实验室输入我们的专属暗号，才能解锁这扇门。
          </p>
          <Link href="/text-lab" className="love-primary-btn">
            去输入暗号
          </Link>
        </div>
      </main>
    );
  }

  if (status === "error" || !data) {
    return (
      <main className="love-center">
        <p style={{ color: "#6b7280" }}>内容加载失败，请稍后刷新重试。</p>
      </main>
    );
  }

  const bgmUrl = data.bgm?.filename
    ? `${API}/api/love/media/${encodeURIComponent(data.bgm.filename)}`
    : "";

  const hasFootprints = Boolean(data.footprints?.length);
  const quizList = data.quiz || [];
  const totalSlides = 2 + (hasFootprints ? 1 : 0) + quizList.length + 1;
  let slideCursor = 0;

  return (
    <main ref={mainRef} className="love-page">
        <FloatingHearts />
      {/* 右上角悬浮 BGM 胶囊 */}
      {bgmUrl && (
        <>
          <audio ref={audioRef} src={bgmUrl} loop preload="none" />
          <button
            type="button"
            className="love-bgm-btn"
            onClick={toggleBgm}
            aria-label={playing ? "暂停背景音乐" : "播放背景音乐"}
            title={data.bgm?.title || "背景音乐"}
          >
            <span className={`love-bgm-disc ${playing ? "is-spinning" : ""}`}>
              {playing ? "💿" : "🔇"}
            </span>
            <span>{playing ? "播放中" : "开启音乐"}</span>
          </button>
        </>
      )}

      {/* 右侧极简分屏进度点 */}
      <nav className="love-dots" aria-label="页面进度">
        {Array.from({ length: totalSlides }).map((_, idx) => (
          <button
            key={idx}
            type="button"
            aria-label={`跳到第 ${idx + 1} 页`}
            className={`love-dot ${activeSlide === idx ? "is-active" : ""}`}
            onClick={() => scrollToSlide(idx)}
          />
        ))}
      </nav>

      {/* 第 1 屏：封面 */}
      <section className="love-slide" data-slide="cover" data-slide-index={slideCursor++}>
        <span className="love-cover-badge" data-anim style={{ opacity: 0 }}>
          1ST ANNIVERSARY
        </span>
        <h1 className="love-cover-title love-serif" data-anim style={{ opacity: 0 }}>
          {data.title}
        </h1>
        <p className="love-cover-date" data-anim style={{ opacity: 0 }}>
          SINCE {data.start_date}
        </p>
        <div data-anim style={{ opacity: 0 }}>
          <button type="button" className="love-primary-btn" onClick={handleStartJourney}>
            开启这一年的回忆 ↓
          </button>
        </div>
        <span className="love-scroll-hint">向上滑动继续</span>
      </section>

      {/* 第 2 屏：年度数据回忆 */}
      <section className="love-slide" data-slide="stats" data-slide-index={slideCursor++}>
        <p className="love-kicker" data-anim style={{ opacity: 0 }}>OUR NUMBERS</p>
        <h2 className="love-heading love-serif" data-anim style={{ opacity: 0 }}>
          这一年的足迹
        </h2>
        <p className="love-sub" data-anim style={{ opacity: 0 }}>
          把平凡日子里的每一次心动，都折算成数字
        </p>
        <div className="love-stats-grid">
          {(data.stats || []).map((item, idx) => (
            <div key={idx} className="love-stat-card" data-anim style={{ opacity: 0 }}>
              <div className="love-stat-label">{item.label}</div>
              <div className="love-stat-value love-serif">{item.value}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 第 3 屏：时空足迹互动地图 + 拍立得 */}
      {hasFootprints && (
        <section className="love-slide" data-slide="map" data-slide-index={slideCursor++}>
          <p className="love-kicker" data-anim style={{ opacity: 0 }}>OUR FOOTPRINTS</p>
          <h2 className="love-heading love-serif" data-anim style={{ opacity: 0 }}>
            时空足迹
          </h2>
          <p className="love-sub" data-anim style={{ opacity: 0 }}>
            点击城市切换足迹，点开底部照片查看拍立得回忆
          </p>
          <div style={{ width: "100%", display: "flex", justifyContent: "center" }} data-anim>
            <LoveMap footprints={data.footprints} />
          </div>
        </section>
      )}

      {/* 第 4 屏：默契小问答 */}
      {quizList.map((q, qIdx) => {
        const picked = answers[qIdx];
        const isAnswered = picked !== undefined;
        const isRight = picked === q.answer_index;
        return (
          <section
            key={qIdx}
            className="love-slide"
            data-slide={`quiz-${qIdx}`}
            data-slide-index={slideCursor++}
          >
            <p className="love-kicker" data-anim style={{ opacity: 0 }}>
              QUIZ 0{qIdx + 1}
            </p>
            <h2
              className="love-heading love-serif"
              style={{ maxWidth: "360px", marginBottom: "24px", opacity: 0 }}
              data-anim
            >
              {q.question}
            </h2>
            <div className="love-quiz-box">
              {q.options.map((opt, oIdx) => (
                <button
                  key={oIdx}
                  type="button"
                  data-anim
                  style={{ opacity: 0 }}
                  onClick={() => setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))}
                  className={`love-quiz-opt ${picked === oIdx ? "is-picked" : ""}`}
                >
                  {opt}
                </button>
              ))}
            </div>
            {isAnswered && (
              <div className={`love-quiz-reply ${isRight ? "is-right" : "is-wrong"}`}>
                {isRight ? q.right_reply : q.wrong_reply}
              </div>
            )}
          </section>
        );
      })}

      {/* 第 5 屏：信纸情书 + 真实缺口电子票根 */}
      <section className="love-slide" data-slide="letter" data-slide-index={slideCursor++}>
        <p className="love-kicker" data-anim style={{ opacity: 0 }}>A LETTER FOR YOU</p>
        <div className="love-letter-wrap">
          <div className="love-letter-paper">
            <p className="love-letter-greeting love-serif" data-anim style={{ opacity: 0 }}>
              {data.letter?.greeting}
            </p>
            {(data.letter?.paragraphs || []).map((p, idx) => (
              <p key={idx} className="love-letter-p love-serif" data-anim style={{ opacity: 0 }}>
                {p}
              </p>
            ))}
            <p className="love-letter-sign love-serif" data-anim style={{ opacity: 0 }}>
              —— {data.letter?.signature}
            </p>
          </div>
          <div className="love-ticket-stub" data-anim style={{ opacity: 0 }}>
            <div>
              <div className="love-ticket-title">一周年纪念电子票根</div>
              <div className="love-ticket-sub">ADMIT TWO · SINCE {data.start_date}</div>
            </div>
            <span className="love-ticket-no">{data.letter?.ticket_no}</span>
          </div>
        </div>
        <div className="love-end-actions" data-anim style={{ opacity: 0 }}>
          <button
            type="button"
            className="love-end-btn"
            onClick={() => scrollToSlide(0)}
          >
            ↻ 重温一遍
          </button>
          <span className="love-end-sep">·</span>
          <Link href="/text-lab" className="love-end-btn">
            收好回忆，返回实验室
          </Link>
        </div>
      </section>
    </main>
  );
}