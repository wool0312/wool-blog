"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { animate } from "animejs";

// ==========================================
// 🎛️ 速度调节区（改这里就能试不同节奏）
// ==========================================
const SPEED_SCALE = 1.4; // 总倍率：1.0=原速，1.4=偏慢，1.8=慢放

const TIMING = {
  scrollWaitMs: 260,  // 手机端滚到结果卡片的缓冲时间
  climbMs: 750,       // 0% -> 99% 攀升时长
  pauseAt99Ms: 280,   // 在 99% 停顿蓄力时长
  stepMs: 220,        // 破表后每个专属数字停留时长
  flashMs: 160,       // 炸裂瞬间暖白闪屏时长
  explodeMs: 1000,    // 页面元素飞散时长
  modalDelayMs: 220,  // 炸裂后多久弹出居中按钮
};
const ms = (val) => Math.round(val * SPEED_SCALE);

export default function LoveOverloadEffect({
  active,
  triggerKey,
  cardRef,
  scoreRef,
  unlockPath = "/love",
  eggMessage = "检测到专属暗号，秘密空间已为你开启",
  onRestore,
}) {
  const [mounted, setMounted] = useState(false);
  const [phase, setPhase] = useState("idle"); // idle | climbing | overload | exploded
  const [flash, setFlash] = useState(false);

  const canvasRef = useRef(null);
  const modalRef = useRef(null);
  const blastedElsRef = useRef([]);
  const rafRef = useRef(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  function restorePage(smooth = true) {
    const els = blastedElsRef.current;
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";

    if (cardRef?.current) {
      cardRef.current.style.boxShadow = "";
      cardRef.current.style.borderColor = "";
    }
    if (scoreRef?.current) {
      scoreRef.current.style.color = "";
      scoreRef.current.style.transform = "";
      scoreRef.current.textContent = "∞";
    }

    if (els.length > 0) {
      if (smooth) {
        animate(els, {
          translateX: 0,
          translateY: 0,
          rotate: 0,
          scale: 1,
          opacity: 1,
          duration: 650,
          ease: "outExpo",
          onComplete: () => {
            els.forEach((el) => {
              el.style.transform = "";
              el.style.opacity = "";
              el.style.pointerEvents = "";
            });
          },
        });
      } else {
        els.forEach((el) => {
          el.style.transform = "";
          el.style.opacity = "";
          el.style.pointerEvents = "";
        });
      }
      blastedElsRef.current = [];
    }
  }

  useEffect(() => {
    if (!active || !mounted) {
      setPhase("idle");
      return;
    }

    let cancelled = false;
    const timers = [];
    const wait = (t) =>
      new Promise((resolve) => {
        const id = setTimeout(resolve, t);
        timers.push(id);
      });

    async function runSequence() {
      const scoreEl = scoreRef?.current;
      const cardEl = cardRef?.current;

      // 手机端自动把结果卡片滚到视野中央
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: "smooth", block: "center" });
        await wait(TIMING.scrollWaitMs);
        if (cancelled) return;
      }

      setPhase("climbing");

      // 1. 分数从 0% 飙升到 99%
      if (scoreEl) {
        const counter = { val: 0 };
        animate(counter, {
          val: 99,
          duration: ms(TIMING.climbMs),
          ease: "outCubic",
          onUpdate: () => {
            if (!cancelled && scoreEl) {
              scoreEl.textContent = `${Math.round(counter.val)}%`;
            }
          },
        });
      }
      await wait(ms(TIMING.climbMs));
      if (cancelled) return;

      // 2. 在 99% 停顿蓄力
      await wait(ms(TIMING.pauseAt99Ms));
      if (cancelled) return;

      // 3. 冲破极限：闪烁专属数字 + 原卡片发光震动
      setPhase("overload");
      if (scoreEl) {
        scoreEl.style.color = "#e11d48";
        scoreEl.style.display = "inline-block";
      }
      if (cardEl) {
        cardEl.style.transition = "box-shadow 0.3s ease, border-color 0.3s ease";
        cardEl.style.boxShadow = "0 0 36px rgba(244, 63, 94, 0.55)";
        cardEl.style.borderColor = "#fb7185";
      }

      const milestones = ["100%", "520%", "1219%", "1314%", "∞"];
      for (let i = 0; i < milestones.length; i++) {
        if (cancelled) return;
        if (scoreEl) {
          scoreEl.textContent = milestones[i];
          animate(scoreEl, {
            scale: [1.35 + i * 0.08, 1.05 + i * 0.05],
            duration: ms(TIMING.stepMs) * 0.8,
            ease: "outQuad",
          });
        }
        if (cardEl) {
          const power = 4 + i * 3.5;
          animate(cardEl, {
            translateX: [power, -power, power * 0.7, -power * 0.7, 0],
            translateY: [-power * 0.5, power * 0.5, -power * 0.3, 0],
            rotate: [i * 0.4, -i * 0.4, 0],
            duration: ms(TIMING.stepMs) * 0.9,
            ease: "linear",
          });
        }
        await wait(ms(TIMING.stepMs));
      }
      if (cancelled) return;

      // 4. 关键修复：先同时锁死 html 和 body，防止飞散元素撑大手机视口
      document.documentElement.style.overflow = "hidden";
      document.body.style.overflow = "hidden";
      setFlash(true);

      const targets = Array.from(
        document.querySelectorAll("header, nav, main > *, footer")
      ).filter((el) => !el.closest("[data-love-overload]"));

      blastedElsRef.current = targets;

      targets.forEach((el) => {
        el.style.pointerEvents = "none";
        const angle = Math.random() * Math.PI * 2;
        const dist = 240 + Math.random() * 340;
        animate(el, {
          translateX: Math.cos(angle) * dist,
          translateY: Math.sin(angle) * dist - 50,
          rotate: (Math.random() - 0.5) * 90,
          scale: 0.65 + Math.random() * 0.25,
          opacity: 0,
          duration: ms(TIMING.explodeMs),
          ease: "outExpo",
        });
      });

      setPhase("exploded");
      await wait(ms(TIMING.flashMs));
      if (cancelled) return;
      setFlash(false);

      // 5. 居中秘密入口卡片浮现
      await wait(ms(TIMING.modalDelayMs));
      if (!cancelled && modalRef.current) {
        animate(modalRef.current, {
          opacity: [0, 1],
          scale: [0.84, 1],
          translateY: [24, 0],
          duration: 750,
          ease: "outBack",
        });
      }
    }

    runSequence();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      restorePage(false);
    };
  }, [active, triggerKey, mounted]);

  // Canvas 爱心 + 星光粒子烟花
  useEffect(() => {
    if (phase !== "exploded" || !canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;

    function resize() {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    const colors = ["#f43f5e", "#fb7185", "#fda4af", "#fecdd3", "#fde047", "#ffffff"];
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;

    const particles = Array.from({ length: 95 }, (_, idx) => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2.5 + Math.random() * 11;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.5,
        size: idx % 3 === 0 ? 7 + Math.random() * 9 : 2.5 + Math.random() * 4,
        isHeart: idx % 3 === 0,
        color: colors[idx % colors.length],
        alpha: 1,
        decay: 0.008 + Math.random() * 0.01,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.12,
      };
    });

    const rainHearts = Array.from({ length: 24 }, () => ({
      x: Math.random() * window.innerWidth,
      y: -20 - Math.random() * window.innerHeight * 0.6,
      vy: 0.7 + Math.random() * 1.1,
      vx: (Math.random() - 0.5) * 0.5,
      size: 6 + Math.random() * 8,
      color: colors[Math.floor(Math.random() * 4)],
      alpha: 0.25 + Math.random() * 0.45,
      sway: Math.random() * Math.PI * 2,
    }));

    function drawHeart(x, y, size, color, alpha, rot = 0) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = color;
      ctx.beginPath();
      const s = size * 0.5;
      ctx.moveTo(0, s * 0.4);
      ctx.bezierCurveTo(-s, -s * 0.4, -s * 1.1, s * 0.9, 0, s * 1.6);
      ctx.bezierCurveTo(s * 1.1, s * 0.9, s, -s * 0.4, 0, s * 0.4);
      ctx.fill();
      ctx.restore();
    }

    function tick() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      for (const p of particles) {
        if (p.alpha <= 0) continue;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.975;
        p.vy = p.vy * 0.975 + 0.14;
        p.rot += p.vRot;
        p.alpha -= p.decay;

        if (p.isHeart) {
          drawHeart(p.x, p.y, p.size, p.color, p.alpha, p.rot);
        } else {
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      for (const h of rainHearts) {
        h.sway += 0.02;
        h.y += h.vy;
        h.x += h.vx + Math.sin(h.sway) * 0.35;
        if (h.y > window.innerHeight + 30) {
          h.y = -20;
          h.x = Math.random() * window.innerWidth;
        }
        drawHeart(h.x, h.y, h.size, h.color, h.alpha, Math.sin(h.sway) * 0.2);
      }

      rafRef.current = requestAnimationFrame(tick);
    }

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("resize", resize);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [phase]);

  if (!mounted || phase === "idle") return null;

  return createPortal(
    <div data-love-overload="true">
      {/* 顶部过载警告条 */}
      {phase === "overload" && (
        <div
          style={{
            position: "fixed",
            top: "24px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 9998,
            padding: "10px 20px",
            borderRadius: "999px",
            background: "rgba(225, 29, 72, 0.92)",
            color: "#ffffff",
            fontSize: "13px",
            fontWeight: 700,
            letterSpacing: "0.08em",
            boxShadow: "0 10px 28px rgba(225, 29, 72, 0.45)",
            whiteSpace: "nowrap",
          }}
        >
          ⚠️ 检测到心动浓度超标 · 系统过载中
        </div>
      )}

      {/* 炸裂瞬间暖白柔光闪屏 */}
      {flash && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: "100vw",
            height: "100dvh",
            zIndex: 10000,
            background: "radial-gradient(circle, #ffffff 0%, #ffe4e6 100%)",
            pointerEvents: "none",
          }}
        />
      )}

      {/* 炸裂后的全屏浪漫幕布 + 烟花画布 + 居中秘密入口 */}
      {phase === "exploded" && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            width: "100vw",
            height: "100dvh",
            zIndex: 9999,
            boxSizing: "border-box",
            overflow: "hidden",
            background:
              "radial-gradient(circle at 50% 45%, rgba(255, 241, 242, 0.92) 0%, rgba(255, 228, 230, 0.96) 55%, rgba(253, 242, 248, 0.98) 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
        >
          <canvas
            ref={canvasRef}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              pointerEvents: "none",
            }}
          />

          <div
            ref={modalRef}
            style={{
              position: "relative",
              zIndex: 2,
              opacity: 0,
              width: "min(340px, 100%)",
              boxSizing: "border-box",
              padding: "32px 24px 24px",
              borderRadius: "24px",
              background: "rgba(255, 255, 255, 0.9)",
              backdropFilter: "blur(14px)",
              border: "1px solid rgba(253, 164, 175, 0.8)",
              boxShadow: "0 24px 60px rgba(225, 29, 72, 0.18)",
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontSize: "11px",
                letterSpacing: "0.24em",
                color: "#e11d48",
                fontWeight: 700,
                marginBottom: "10px",
              }}
            >
              OVERLOAD · ∞%
            </div>
            <h3
              style={{
                margin: "0 0 10px",
                fontSize: "22px",
                color: "#4c0519",
                fontFamily: '"Noto Serif SC", "Songti SC", Georgia, serif',
              }}
            >
              情感分析器被你弄坏啦
            </h3>
            <p
              style={{
                margin: "0 0 26px",
                fontSize: "14px",
                lineHeight: 1.7,
                color: "#9f1239",
              }}
            >
              {eggMessage}
            </p>

            <Link
              href={unlockPath}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                padding: "13px 30px",
                borderRadius: "999px",
                background: "linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)",
                color: "#ffffff",
                textDecoration: "none",
                fontWeight: 700,
                fontSize: "15px",
                letterSpacing: "0.04em",
                boxShadow: "0 12px 28px rgba(225, 29, 72, 0.35)",
              }}
            >
              开启秘密空间 →
            </Link>
          </div>
          <button
            type="button"
            onClick={() => {
              restorePage(true);
              setPhase("idle");
              onRestore?.();
            }}
            style={{
              position: "absolute",
              bottom: "calc(24px + env(safe-area-inset-bottom))",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 2,
              background: "none",
              border: "none",
              color: "#9f1239",
              opacity: 0.42,
              fontSize: "12px",
              letterSpacing: "0.06em",
              cursor: "pointer",
              padding: "8px 14px",
              whiteSpace: "nowrap",
            }}
          >
            返回文字实验室
          </button>
        </div>
      )}
    </div>,
    document.body
  );
}