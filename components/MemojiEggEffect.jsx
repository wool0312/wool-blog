"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { animate } from "animejs";

const CHARACTER_CONFIGS = {
  new_year_sheep: {
    ariaLabel: "小羊的新年问候",
    alt: "小羊头像",
    pokeTitle: "点点小羊",
    ctaLabel: "我想想，马上告诉你 →",
    defaultLines: ["新年快乐呀！🎆", "等等……今天还是什么日子呀？"],
    sprites: {
      base: "/images/sheep/sheep-happy.png",
      talk: "/images/sheep/sheep-talk.png",
      followup: "/images/sheep/sheep-curious.png",
    },
  },
  piggy_tease: {
    ariaLabel: "小猪的调皮回应",
    alt: "小猪头像",
    pokeTitle: "点点小猪",
    ctaLabel: "我想想口令是什么 →",
    defaultLines: ["你才是猪猪！🐷", "快想想口令是什么～"],
    sprites: {
      base: "/images/pig/pig-happy.png",
      talk: "/images/pig/pig-talk.png",
      followup: "/images/pig/pig-curious.png",
    },
  },
};

export const SUPPORTED_MEMOJI_EGGS = new Set(Object.keys(CHARACTER_CONFIGS));

export default function MemojiEggEffect({
  active,
  eggType = "new_year_sheep",
  triggerId,
  lines,
  onClose,
  onReplyClick,
}) {
  const config = CHARACTER_CONFIGS[eggType] || CHARACTER_CONFIGS.new_year_sheep;

  const [mounted, setMounted] = useState(false);
  const [spriteKey, setSpriteKey] = useState("base");
  const [tilted, setTilted] = useState(false);
  const [shownLines, setShownLines] = useState([]);
  const [isTypingDots, setIsTypingDots] = useState(false);
  const [showAction, setShowAction] = useState(false);

  const stageRef = useRef(null);
  const avatarRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    setMounted(true);
    // 预加载所有角色表情，避免说话切帧闪烁
    Object.values(CHARACTER_CONFIGS).forEach((cfg) => {
      Object.values(cfg.sprites).forEach((src) => {
        const img = new Image();
        img.src = src;
      });
    });
  }, []);

  // 主演出序列：弹出 -> 说话打字 -> 停顿 -> 歪头追问 -> 显示回应按钮
  useEffect(() => {
    if (!active || !mounted) return;

    let cancelled = false;
    const timers = [];
    let talkInterval = null;

    const wait = (ms) =>
      new Promise((resolve) => {
        const id = setTimeout(resolve, ms);
        timers.push(id);
      });

    const stopTalking = (restKey) => {
      if (talkInterval) {
        clearInterval(talkInterval);
        talkInterval = null;
      }
      if (!cancelled) setSpriteKey(restKey);
    };

    const startTalking = (restKey) => {
      stopTalking(restKey);
      let open = true;
      setSpriteKey("talk");
      talkInterval = setInterval(() => {
        if (cancelled) return;
        open = !open;
        setSpriteKey(open ? "talk" : restKey);
      }, 175);
    };

    async function typeLine(lineIndex, text, restKey) {
      startTalking(restKey);
      const chars = Array.from(text);
      for (let i = 1; i <= chars.length; i++) {
        if (cancelled) return;
        const partial = chars.slice(0, i).join("");
        setShownLines((prev) => {
          const next = [...prev];
          next[lineIndex] = partial;
          return next;
        });
        await wait(78);
      }
      stopTalking(restKey);
    }

    async function runShow() {
      setSpriteKey("base");
      setTilted(false);
      setShownLines([]);
      setIsTypingDots(false);
      setShowAction(false);

      await wait(24);
      if (cancelled) return;

      if (stageRef.current) {
        animate(stageRef.current, {
          opacity: [0, 1],
          translateY: [32, 0],
          scale: [0.88, 1],
          duration: 560,
          ease: "outBack",
        });
      }

      if (avatarRef.current) {
        animate(avatarRef.current, {
          translateY: [48, 0],
          scale: [0.55, 1],
          rotate: [0, 0],
          duration: 680,
          ease: "outBack",
        });
      }

      await wait(360);
      if (cancelled) return;

      const scriptLines =
        Array.isArray(lines) && lines.length > 0 ? lines : config.defaultLines;

      // 第 1 句
      await typeLine(0, scriptLines[0], "base");
      if (cancelled) return;

      // 活泼蹦跶一下
      if (avatarRef.current) {
        animate(avatarRef.current, {
          translateY: [0, -10, 0],
          scale: [1, 1.05, 1],
          duration: 420,
          ease: "outQuad",
        });
      }

      // 第 2 句及后续：歪头追问/催促
      if (scriptLines.length > 1) {
        await wait(820);
        if (cancelled) return;

        setIsTypingDots(true);
        setTilted(true);
        setSpriteKey("followup");
        if (avatarRef.current) {
          animate(avatarRef.current, {
            rotate: [0, -8],
            scale: [1, 1.04, 1],
            duration: 480,
            ease: "outBack",
          });
        }

        await wait(600);
        if (cancelled) return;
        setIsTypingDots(false);

        for (let idx = 1; idx < scriptLines.length; idx++) {
          await typeLine(idx, scriptLines[idx], "followup");
          if (cancelled) return;
          if (idx < scriptLines.length - 1) {
            await wait(550);
          }
        }
      }

      await wait(240);
      if (!cancelled) {
        setShowAction(true);
      }
    }

    runShow();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      if (talkInterval) clearInterval(talkInterval);
    };
  }, [active, eggType, triggerId, mounted, lines, config.defaultLines]);

  // 柔光氛围星光粒子画布
  useEffect(() => {
    if (!active || !mounted || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    let rafId = null;

    function resize() {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    const colors = ["#fb7185", "#fda4af", "#fbbf24", "#fde68a", "#ffffff"];
    const dots = Array.from({ length: 34 }, (_, idx) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 2 + Math.random() * 3.5,
      vy: -(0.22 + Math.random() * 0.45),
      vx: (Math.random() - 0.5) * 0.25,
      phase: Math.random() * Math.PI * 2,
      color: colors[idx % colors.length],
    }));

    function tick() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (const d of dots) {
        d.phase += 0.03;
        d.y += d.vy;
        d.x += d.vx + Math.sin(d.phase) * 0.2;
        if (d.y < -12) {
          d.y = window.innerHeight + 12;
          d.x = Math.random() * window.innerWidth;
        }
        ctx.save();
        ctx.globalAlpha = 0.25 + (Math.sin(d.phase) + 1) * 0.28;
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("resize", resize);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [active, mounted]);

  function handlePokeAvatar() {
    if (!avatarRef.current) return;
    animate(avatarRef.current, {
      scale: [1, 1.1, 0.95, 1],
      rotate: tilted ? [-8, -14, -4, -8] : [0, 6, -5, 0],
      duration: 460,
      ease: "outElastic(1, .6)",
    });
  }

  if (!active || !mounted) return null;

  return createPortal(
    <div
      className="memoji-egg-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={config.ariaLabel}
      onClick={onClose}
    >
      <style>{`
        .memoji-egg-overlay {
          position: fixed;
          inset: 0;
          z-index: 9500;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background: radial-gradient(
            circle at 50% 42%,
            rgba(255, 248, 245, 0.88) 0%,
            rgba(255, 234, 238, 0.92) 55%,
            rgba(244, 224, 236, 0.95) 100%
          );
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
        }
        .memoji-egg-canvas {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
        }
        .memoji-egg-stage {
          position: relative;
          z-index: 2;
          width: min(360px, 100%);
          display: flex;
          flex-direction: column;
          align-items: center;
          opacity: 0;
        }
        .memoji-egg-close {
          position: absolute;
          top: -8px;
          right: 0;
          width: 34px;
          height: 34px;
          border-radius: 999px;
          border: 1px solid rgba(159, 18, 57, 0.14);
          background: rgba(255, 255, 255, 0.78);
          color: #881337;
          font-size: 18px;
          line-height: 1;
          cursor: pointer;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: transform 0.2s ease, background 0.2s ease;
        }
        .memoji-egg-close:hover {
          background: rgba(255, 255, 255, 0.98);
        }
        .memoji-egg-close:active {
          transform: scale(0.92);
        }
        .memoji-avatar-wrap {
          position: relative;
          width: 188px;
          height: 188px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 14px;
          cursor: pointer;
          user-select: none;
          -webkit-tap-highlight-color: transparent;
        }
        .memoji-avatar-halo {
          position: absolute;
          width: 158px;
          height: 158px;
          border-radius: 50%;
          background: radial-gradient(
            circle,
            rgba(255, 255, 255, 0.96) 0%,
            rgba(255, 232, 237, 0.78) 65%,
            rgba(254, 205, 211, 0) 100%
          );
          box-shadow: 0 18px 42px rgba(225, 29, 72, 0.14);
        }
        .memoji-avatar-bob {
          position: relative;
          z-index: 2;
          width: 176px;
          height: 176px;
          animation: memojiFloatBob 3.2s ease-in-out infinite;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .memoji-avatar-img {
          width: 100%;
          height: 100%;
          object-fit: contain;
          filter: drop-shadow(0 14px 22px rgba(136, 19, 55, 0.18));
          pointer-events: none;
        }
        @keyframes memojiFloatBob {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-7px); }
        }
        .memoji-bubbles {
          width: 100%;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
          min-height: 98px;
        }
        .memoji-bubble {
          max-width: 92%;
          padding: 13px 18px;
          border-radius: 20px;
          background: rgba(255, 255, 255, 0.94);
          border: 1px solid rgba(253, 164, 175, 0.45);
          box-shadow: 0 10px 26px rgba(136, 19, 55, 0.09);
          color: #4c0519;
          font-size: 16px;
          font-weight: 600;
          line-height: 1.6;
          text-align: center;
          animation: memojiBubbleIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .memoji-bubble.is-question {
          background: linear-gradient(135deg, #fffdfb 0%, #fff1f2 100%);
          border-color: rgba(244, 63, 94, 0.35);
          color: #881337;
        }
        @keyframes memojiBubbleIn {
          from { opacity: 0; transform: translateY(8px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .memoji-dots {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 12px 18px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.9);
          border: 1px solid rgba(253, 164, 175, 0.4);
        }
        .memoji-dots span {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #fb7185;
          animation: memojiDotBounce 1.1s ease-in-out infinite;
        }
        .memoji-dots span:nth-child(2) { animation-delay: 0.16s; }
        .memoji-dots span:nth-child(3) { animation-delay: 0.32s; }
        @keyframes memojiDotBounce {
          0%, 80%, 100% { opacity: 0.35; transform: translateY(0); }
          40% { opacity: 1; transform: translateY(-4px); }
        }
        .memoji-cta-btn {
          margin-top: 20px;
          padding: 12px 26px;
          border-radius: 999px;
          border: none;
          background: linear-gradient(135deg, #f43f5e 0%, #e11d48 100%);
          color: #ffffff;
          font-size: 14px;
          font-weight: 600;
          letter-spacing: 0.04em;
          cursor: pointer;
          box-shadow: 0 12px 28px rgba(225, 29, 72, 0.28);
          transition: transform 0.2s ease, box-shadow 0.2s ease;
          animation: memojiBubbleIn 0.36s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .memoji-cta-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 14px 32px rgba(225, 29, 72, 0.34);
        }
        .memoji-cta-btn:active {
          transform: scale(0.96);
        }
      `}</style>

      <canvas ref={canvasRef} className="memoji-egg-canvas" />

      <div
        ref={stageRef}
        className="memoji-egg-stage"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="memoji-egg-close"
          onClick={onClose}
          aria-label="关闭弹窗"
        >
          ×
        </button>

        <div
          ref={avatarRef}
          className="memoji-avatar-wrap"
          onClick={handlePokeAvatar}
          title={config.pokeTitle}
        >
          <div className="memoji-avatar-halo" aria-hidden="true" />
          <div className="memoji-avatar-bob">
            <img
              src={config.sprites[spriteKey]}
              alt={config.alt}
              className="memoji-avatar-img"
              draggable={false}
            />
          </div>
        </div>

        <div className="memoji-bubbles">
          {shownLines.map((line, idx) => (
            <div
              key={idx}
              className={`memoji-bubble ${idx > 0 ? "is-question" : ""}`}
            >
              {line}
            </div>
          ))}
          {isTypingDots && (
            <div className="memoji-dots" aria-label="正在输入">
              <span />
              <span />
              <span />
            </div>
          )}
        </div>

        {showAction && (
          <button
            type="button"
            className="memoji-cta-btn"
            onClick={onReplyClick}
          >
            {config.ctaLabel}
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
