"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { animate, stagger } from "animejs";
import "../css/love.css";
import FloatingHearts from "./FloatingHearts.jsx";
import LoveLetterSection from "./LoveLetterSection.jsx";
import LoveQuizSlide from "./LoveQuizSlide.jsx";
import OneMoreThingOverlay from "./OneMoreThingOverlay.jsx";

const LoveMap = dynamic(() => import("./LoveMap.jsx"), { ssr: false });

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "";

// 检测当前浏览器是否允许编程调节 audio.volume（iOS Safari 下 volume 为只读）
function canAdjustVolume(audio) {
  if (!audio) return false;
  try {
    const prev = audio.volume;
    const probe = prev > 0.5 ? 0.45 : 0.55;
    audio.volume = probe;
    const supported = Math.abs(audio.volume - probe) < 0.02;
    audio.volume = prev;
    return supported;
  } catch {
    return false;
  }
}

export default function LoveView() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading");
  const [answers, setAnswers] = useState({});
  const [savedAnswers, setSavedAnswers] = useState({});
  const [selfies, setSelfies] = useState([]);
  const [playing, setPlaying] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  const [showOneMoreEntry, setShowOneMoreEntry] = useState(false);
  const [oneMoreOpen, setOneMoreOpen] = useState(false);
  const [pullLift, setPullLift] = useState(0);

  const mainRef = useRef(null);
  const audioRef = useRef(null);
  const altAudioRef = useRef(null);
  const fadeRafRef = useRef(null);
  const omtTimerRef = useRef(null);
  const touchStartYRef = useRef(null);
  const pullDeltaRef = useRef(0);
  const oneMoreOpenRef = useRef(false);
  const animatedSetRef = useRef(new Set());

  useEffect(() => {
    return () => {
      if (omtTimerRef.current) clearTimeout(omtTimerRef.current);
      if (fadeRafRef.current) cancelAnimationFrame(fadeRafRef.current);
    };
  }, []);

  // 隐藏入口出现后：提前预加载新 BGM，并平滑滚到底部让 one more thing? 自动进入视野
  useEffect(() => {
    if (!showOneMoreEntry) return;

    if (altAudioRef.current && altAudioRef.current.readyState === 0) {
      try {
        altAudioRef.current.load();
      } catch {
        // 忽略预加载异常
      }
    }

    const scrollTimer = setTimeout(() => {
      const scroller = mainRef.current;
      if (scroller) {
        scroller.scrollTo({
          top: scroller.scrollHeight,
          behavior: "smooth",
        });
      }
    }, 60);

    return () => clearTimeout(scrollTimer);
  }, [showOneMoreEntry]);

  useEffect(() => {
    async function loadContent() {
      try {
        const [contentRes, answersRes, selfiesRes] = await Promise.all([
          fetch(`${API}/api/love/content`, {
            credentials: "include",
            cache: "no-store",
          }),
          fetch(`${API}/api/love/answers`, {
            credentials: "include",
            cache: "no-store",
          }).catch(() => null),
          fetch(`${API}/api/love/selfies`, {
            credentials: "include",
            cache: "no-store",
          }).catch(() => null),
        ]);
        if (contentRes.status === 401) {
          setStatus("locked");
          return;
        }
        if (!contentRes.ok) throw new Error(`HTTP ${contentRes.status}`);
        const json = await contentRes.json();
        setData(json);

        if (answersRes && answersRes.ok) {
          const savedList = await answersRes.json();
          const map = {};
          for (const item of savedList || []) {
            if (item?.question_id) {
              map[item.question_id] = item;
            }
          }
          setSavedAnswers(map);
        }
        if (selfiesRes && selfiesRes.ok) {
          const selfieList = await selfiesRes.json();
          if (Array.isArray(selfieList)) {
            setSelfies(selfieList);
          }
        }
        setStatus("ready");
      } catch {
        setStatus("error");
      }
    }
    loadContent();
  }, []);

  async function handleSaveQuizAnswer(payload) {
    const res = await fetch(`${API}/api/love/answers`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let detail = "保存失败，请稍后重试";
      try {
        const errBody = await res.json();
        if (typeof errBody?.detail === "string") detail = errBody.detail;
      } catch {
        // 忽略非 JSON 错误体
      }
      throw new Error(detail);
    }
    const saved = await res.json();
    setSavedAnswers((prev) => ({ ...prev, [saved.question_id]: saved }));
    return saved;
  }

  async function handleUploadSelfie(file) {
    const formData = new FormData();
    formData.append("file", file);
    const res = await fetch(`${API}/api/love/selfies`, {
      method: "POST",
      credentials: "include",
      body: formData,
    });
    if (!res.ok) {
      let detail = "上传失败，请稍后重试";
      try {
        const errBody = await res.json();
        if (typeof errBody?.detail === "string") detail = errBody.detail;
      } catch {
        // 忽略非 JSON 错误体
      }
      throw new Error(detail);
    }
    const body = await res.json();
    if (Array.isArray(body?.selfies)) {
      setSelfies(body.selfies);
    }
    return body;
  }

  async function handleDeleteSelfie(selfieId) {
    const res = await fetch(`${API}/api/love/selfies/${selfieId}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!res.ok) {
      let detail = "删除失败，请稍后重试";
      try {
        const errBody = await res.json();
        if (typeof errBody?.detail === "string") detail = errBody.detail;
      } catch {
        // 忽略非 JSON 错误体
      }
      throw new Error(detail);
    }
    const body = await res.json();
    if (Array.isArray(body?.selfies)) {
      setSelfies(body.selfies);
    }
    return body;
  }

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

  function cancelAudioFade() {
    if (fadeRafRef.current) {
      cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
  }

  function runAudioCrossfade(fromAudio, toAudio, durationMs) {
    cancelAudioFade();
    const fromPlaying = Boolean(fromAudio && !fromAudio.paused);
    const startFromVol = fromPlaying ? fromAudio.volume : 0;
    const startTime = performance.now();

    function step(now) {
      const p = Math.min((now - startTime) / durationMs, 1);
      if (fromPlaying && fromAudio) {
        try {
          fromAudio.volume = Math.max(0, startFromVol * (1 - p));
        } catch {
          // 忽略只读 volume
        }
      }
      if (toAudio) {
        try {
          toAudio.volume = Math.min(1, p);
        } catch {
          // 忽略只读 volume
        }
      }

      if (p < 1) {
        fadeRafRef.current = requestAnimationFrame(step);
      } else {
        fadeRafRef.current = null;
        if (fromAudio) {
          fromAudio.pause();
          try {
            fromAudio.volume = 1;
          } catch {
            // 忽略只读 volume
          }
        }
      }
    }

    fadeRafRef.current = requestAnimationFrame(step);
  }

  function handleTicketSaved() {
    if (showOneMoreEntry || omtTimerRef.current) return;
    omtTimerRef.current = setTimeout(() => {
      omtTimerRef.current = null;
      setShowOneMoreEntry(true);
    }, 2500);
  }

  // 在用户点击或上拉结束的手势回调中同步调用 play()，兼容 iOS Safari / 微信浏览器
  function triggerOneMoreThing() {
    if (oneMoreOpenRef.current) return;
    oneMoreOpenRef.current = true;
    setPullLift(0);
    setOneMoreOpen(true);

    cancelAudioFade();
    const oldAudio = audioRef.current;
    const newAudio = altAudioRef.current;

    if (newAudio) {
      try {
        newAudio.currentTime = 0;
      } catch {
        // 音频尚未就绪时忽略
      }

      const supportsVolume =
        canAdjustVolume(newAudio) && (!oldAudio || canAdjustVolume(oldAudio));

      if (supportsVolume) {
        try {
          newAudio.volume = 0;
        } catch {
          // 忽略只读 volume
        }
        const playPromise = newAudio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {});
        }
        runAudioCrossfade(oldAudio, newAudio, 1300);
      } else {
        // iOS 等 volume 只读环境：直接平稳切换，避免双曲重叠且不报错
        if (oldAudio && !oldAudio.paused) {
          oldAudio.pause();
        }
        const playPromise = newAudio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {});
        }
      }
    } else if (oldAudio && !oldAudio.paused) {
      oldAudio.pause();
    }
  }

  function handleCloseOneMoreThing() {
    oneMoreOpenRef.current = false;
    setOneMoreOpen(false);
    cancelAudioFade();

    const oldAudio = audioRef.current;
    const newAudio = altAudioRef.current;

    if (oldAudio) {
      const supportsVolume =
        canAdjustVolume(oldAudio) && (!newAudio || canAdjustVolume(newAudio));

      if (supportsVolume) {
        try {
          oldAudio.volume = 0;
        } catch {
          // 忽略只读 volume
        }
        const playPromise = oldAudio.play();
        if (playPromise && typeof playPromise.then === "function") {
          playPromise
            .then(() => setPlaying(true))
            .catch(() => setPlaying(false));
        } else {
          setPlaying(true);
        }
        runAudioCrossfade(newAudio, oldAudio, 900);
      } else {
        if (newAudio && !newAudio.paused) {
          newAudio.pause();
        }
        const playPromise = oldAudio.play();
        if (playPromise && typeof playPromise.then === "function") {
          playPromise
            .then(() => setPlaying(true))
            .catch(() => setPlaying(false));
        } else {
          setPlaying(true);
        }
      }
    } else if (newAudio && !newAudio.paused) {
      newAudio.pause();
    }
  }

  function handleLetterTouchStart(e) {
    if (!showOneMoreEntry || oneMoreOpenRef.current || e.touches.length !== 1) return;
    const scroller = mainRef.current;
    if (!scroller) return;
    const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 14;
    if (atBottom) {
      touchStartYRef.current = e.touches[0].clientY;
      pullDeltaRef.current = 0;
    }
  }

  function handleLetterTouchMove(e) {
    if (touchStartYRef.current === null || e.touches.length !== 1) return;
    const delta = touchStartYRef.current - e.touches[0].clientY;
    if (delta > 0) {
      pullDeltaRef.current = delta;
      setPullLift(Math.min(delta * 0.22, 16));
    } else {
      pullDeltaRef.current = 0;
      setPullLift(0);
    }
  }

  function handleLetterTouchEnd(e) {
    if (touchStartYRef.current === null) return;
    const pulled = pullDeltaRef.current;
    touchStartYRef.current = null;
    pullDeltaRef.current = 0;
    setPullLift(0);
    if (e.type === "touchend" && pulled > 50) {
      triggerOneMoreThing();
    }
  }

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
    ? `${API}/api/love/media/${data.bgm.filename.split("/").map(encodeURIComponent).join("/")}`
    : "";
  const altBgmFilename = data.one_more_thing_bgm?.filename || "audio/bgm-new.mp3";
  const altBgmUrl = altBgmFilename
    ? `${API}/api/love/media/${altBgmFilename.split("/").map(encodeURIComponent).join("/")}`
    : "";

  const hasFootprints = Boolean(data.footprints?.length);
  const quizList = data.quiz || [];
  const totalSlides = 2 + (hasFootprints ? 1 : 0) + quizList.length + 1;
  let slideCursor = 0;

  return (
    <main ref={mainRef} className={`love-page ${oneMoreOpen ? "is-scroll-locked" : ""}`}>
        <FloatingHearts />
      {/* 提前挂载 One more thing 专属 BGM 实例，保证手势回调内同步播放 */}
      {altBgmUrl && <audio ref={altAudioRef} src={altBgmUrl} loop preload="metadata" playsInline />}
      {/* 右上角悬浮 BGM 胶囊 */}
      {bgmUrl && (
        <>
          <audio ref={audioRef} src={bgmUrl} loop preload="none" playsInline />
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

      {/* 第 4 屏：默契小问答（支持选择题 / 偏爱题 / 开放翻牌题 / 当面聊） */}
      {quizList.map((q, qIdx) => {
        const qId = q.id || `quiz-${qIdx}`;
        return (
          <LoveQuizSlide
            key={qId}
            item={q}
            index={qIdx}
            slideIndex={slideCursor++}
            savedAnswer={savedAnswers[qId]}
            onSaveAnswer={handleSaveQuizAnswer}
            pickedChoice={answers[qIdx]}
            onPickChoice={(oIdx) =>
              setAnswers((prev) => ({ ...prev, [qIdx]: oIdx }))
            }
          />
        );
      })}

      {/* 第 5 屏：火漆印拆信 + 可核销电子票根 */}
      <section
        className="love-slide"
        data-slide="letter"
        data-slide-index={slideCursor++}
        onTouchStart={handleLetterTouchStart}
        onTouchMove={handleLetterTouchMove}
        onTouchEnd={handleLetterTouchEnd}
        onTouchCancel={handleLetterTouchEnd}
      >
        <p className="love-kicker" data-anim style={{ opacity: 0 }}>A LETTER FOR YOU</p>

        <div
          data-anim
          style={{ opacity: 0, width: "100%", display: "flex", justifyContent: "center" }}
        >
          <LoveLetterSection
            letter={data.letter}
            startDate={data.start_date}
            title={data.title}
            onTicketSaved={handleTicketSaved}
          />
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

        {showOneMoreEntry && (
          <button
            type="button"
            className="love-omt-entry"
            onClick={triggerOneMoreThing}
            aria-label="开启 One more thing 隐藏彩蛋"
            style={
              pullLift > 0
                ? { transform: `translateY(${-pullLift}px)` }
                : undefined
            }
          >
            <span className="love-omt-oval-wrap">
              <svg
                className="love-omt-oval-svg"
                viewBox="0 0 220 66"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M28 19 C64 5, 162 4, 195 20 C216 30, 211 49, 182 56 C141 65, 58 63, 25 51 C4 43, 6 24, 34 15"
                  stroke="rgba(159, 18, 57, 0.56)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeDasharray="6 4 14 3"
                />
                <path
                  d="M36 14 C78 6, 152 8, 188 22"
                  stroke="rgba(180, 120, 40, 0.32)"
                  strokeWidth="1"
                  strokeLinecap="round"
                />
              </svg>
              <span className="love-omt-handwriting">one more thing?</span>
            </span>
            <svg
              className="love-omt-arrow"
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4 10 L8 6 L12 10"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </section>

      <OneMoreThingOverlay
        open={oneMoreOpen}
        onClose={handleCloseOneMoreThing}
        startDate={data.start_date}
        signature="wool & meiyi"
        selfies={selfies}
        apiBase={API}
        onUploadSelfie={handleUploadSelfie}
        onDeleteSelfie={handleDeleteSelfie}
      />
    </main>
  );
}