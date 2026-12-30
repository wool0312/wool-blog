"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const REVEAL_LINES = [
  {
    text: "One more thing...",
    delay: "2.0s",
    duration: "1.0s",
    variant: "title",
  },
  {
    text: "这一年的故事可以存进服务器，",
    delay: "3.4s",
    duration: "0.95s",
    variant: "body",
  },
  {
    text: "但还有一样东西，像素装不下。",
    delay: "5.0s",
    duration: "0.95s",
    variant: "body",
  },
  {
    text: "它应该待在离你心跳最近的地方。",
    delay: "6.6s",
    duration: "0.95s",
    variant: "body",
  },
  {
    text: "现在，闭上眼睛 10 秒。",
    delay: "8.4s",
    duration: "1.1s",
    variant: "finale",
  },
];

// 第 18.8s 前段文案轻柔淡出，第 20.0s 切入电影尾声定格画面
const INTRO_FADE_OUT_MS = 18800;
const FINALE_SHOW_MS = 20000;

function formatDotDate(raw) {
  if (!raw) return "";
  const parts = String(raw).trim().split(/[-/.]/).filter(Boolean);
  if (parts.length === 3) {
    const [y, m, d] = parts;
    return `${y}.${m.padStart(2, "0")}.${d.padStart(2, "0")}`;
  }
  return String(raw).trim();
}

// 前端轻量压缩自拍，兼顾清晰度与手机端秒传体验
async function compressSelfie(file, maxSide = 1600, quality = 0.85) {
  if (typeof window === "undefined" || !file) return file;
  try {
    const bitmap =
      typeof createImageBitmap === "function"
        ? await createImageBitmap(file)
        : await new Promise((resolve, reject) => {
            const url = URL.createObjectURL(file);
            const img = new Image();
            img.onload = () => {
              URL.revokeObjectURL(url);
              resolve(img);
            };
            img.onerror = (err) => {
              URL.revokeObjectURL(url);
              reject(err);
            };
            img.src = url;
          });

    const srcW = bitmap.width;
    const srcH = bitmap.height;
    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, dstW, dstH);
    if (typeof bitmap.close === "function") bitmap.close();

    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    if (!blob) return file;
    return new File([blob], "selfie.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export default function OneMoreThingOverlay({
  open,
  onClose,
  startDate = "",
  signature = "wool & meiyi",
  selfies = [],
  apiBase = "",
  onUploadSelfie,
  onDeleteSelfie,
}) {
  const [mounted, setMounted] = useState(false);
  const [phase, setPhase] = useState("intro"); // intro | fading | finale
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [previewSelfie, setPreviewSelfie] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [justUploaded, setJustUploaded] = useState(false);

  const dustCanvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const lightboxCardRef = useRef(null);

  function updateLightboxSheen(nx, ny) {
    const el = lightboxCardRef.current;
    if (!el) return;
    const cx = Math.max(-1, Math.min(1, nx));
    const cy = Math.max(-1, Math.min(1, ny));
    el.style.setProperty("--sheen-x", `${50 + cx * 48}%`);
    el.style.setProperty("--sheen-y", `${50 + cy * 48}%`);
    el.style.setProperty("--tilt-x", `${(-cy * 5.5).toFixed(2)}deg`);
    el.style.setProperty("--tilt-y", `${(cx * 6.5).toFixed(2)}deg`);
    el.style.setProperty("--sheen-opacity", "0.26");
  }

  function resetLightboxSheen() {
    const el = lightboxCardRef.current;
    if (!el) return;
    el.style.setProperty("--sheen-x", "50%");
    el.style.setProperty("--sheen-y", "50%");
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--sheen-opacity", "0");
  }

  // 大图打开时重置删除确认态，并被动监听手机陀螺仪
  useEffect(() => {
    setConfirmDelete(false);
    setDeleting(false);
    if (!previewSelfie) return;

    function handleOrientation(e) {
      if (e.gamma === null || e.beta === null) return;
      const nx = e.gamma / 25;
      const ny = (e.beta - 45) / 25;
      updateLightboxSheen(nx, ny);
    }

    window.addEventListener("deviceorientation", handleOrientation);
    return () => {
      window.removeEventListener("deviceorientation", handleOrientation);
    };
  }, [previewSelfie]);

  useEffect(() => {
    setMounted(true);
  }, []);

  // 打开时锁定页面滚动，并启动 20 秒后的尾声转场计时
  useEffect(() => {
    if (!open) {
      setPhase("intro");
      setPreviewSelfie(null);
      setUploadError("");
      setJustUploaded(false);
      return;
    }

    setPhase("intro");
    setPreviewSelfie(null);
    setUploadError("");
    setJustUploaded(false);
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const fadeTimer = setTimeout(() => setPhase("fading"), INTRO_FADE_OUT_MS);
    const finaleTimer = setTimeout(() => setPhase("finale"), FINALE_SHOW_MS);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(finaleTimer);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [open]);

  // 尾声定格阶段：极慢、克制的暖金色细碎光尘
  useEffect(() => {
    if (!open || phase !== "finale" || !dustCanvasRef.current) return;

    const canvas = dustCanvasRef.current;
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

    const palette = ["#D4AF37", "#E9D282", "#F5E6B3", "#FFFDF7"];
    const motes = Array.from({ length: 24 }, (_, idx) => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 0.75 + Math.random() * 1.45,
      vy: -(0.1 + Math.random() * 0.2),
      vx: (Math.random() - 0.5) * 0.1,
      twinkle: Math.random() * Math.PI * 2,
      twinkleSpeed: 0.012 + Math.random() * 0.016,
      maxAlpha: 0.2 + Math.random() * 0.42,
      color: palette[idx % palette.length],
    }));

    function tick() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (const m of motes) {
        m.twinkle += m.twinkleSpeed;
        m.y += m.vy;
        m.x += m.vx + Math.sin(m.twinkle) * 0.08;

        if (m.y < -10) {
          m.y = window.innerHeight + 10;
          m.x = Math.random() * window.innerWidth;
        }
        if (m.x < -10) m.x = window.innerWidth + 10;
        if (m.x > window.innerWidth + 10) m.x = -10;

        const alpha =
          m.maxAlpha * (0.35 + 0.65 * ((Math.sin(m.twinkle) + 1) * 0.5));
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = m.color;
        ctx.shadowColor = "rgba(212, 175, 55, 0.55)";
        ctx.shadowBlur = m.r * 5;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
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
  }, [open, phase]);

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || uploading || !onUploadSelfie) return;

    setUploading(true);
    setUploadError("");
    try {
      const prepared = await compressSelfie(file);
      await onUploadSelfie(prepared);
      setJustUploaded(true);
    } catch (err) {
      setUploadError(err?.message || "上传失败，请重试");
      setTimeout(() => setUploadError(""), 3000);
    } finally {
      setUploading(false);
    }
  }

  async function handleConfirmDelete() {
    if (!previewSelfie?.id || deleting || !onDeleteSelfie) return;
    setDeleting(true);
    try {
      await onDeleteSelfie(previewSelfie.id);
      setPreviewSelfie(null);
      setConfirmDelete(false);
    } catch {
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  function buildMediaUrl(filename) {
    if (!filename) return "";
    return `${apiBase}/api/love/media/${filename
      .split("/")
      .map(encodeURIComponent)
      .join("/")}`;
  }

  if (!mounted || !open) return null;

  const formattedDate = formatDotDate(startDate);
  const kickerText = formattedDate
    ? `${formattedDate} · 1ST ANNIVERSARY`
    : "1ST ANNIVERSARY";
  const wallSelfies = selfies.slice(-3);

  return createPortal(
    <div
      className={`omt-overlay ${phase === "finale" ? "is-finale" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="One more thing"
    >
      <style>{`
        .omt-overlay {
          position: fixed;
          inset: 0;
          z-index: 9999;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 56px 24px calc(44px + env(safe-area-inset-bottom));
          background: #0B0A08;
          color: #F5F2EB;
          touch-action: none;
          overscroll-behavior: contain;
          overflow: hidden;
          animation: omtCurtainIn 1.2s cubic-bezier(0.22, 1, 0.36, 1) both;
        }

        /* 暖金中心光晕：尾声定格时轻微点亮 */
        .omt-glow {
          position: absolute;
          inset: 0;
          pointer-events: none;
          background: radial-gradient(
            circle at 50% 44%,
            rgba(212, 175, 55, 0.16) 0%,
            rgba(212, 175, 55, 0.05) 34%,
            rgba(11, 10, 8, 0) 64%
          );
          opacity: 0.45;
          transition: opacity 2.2s ease, transform 2.6s ease;
          transform: scale(0.94);
        }
        .omt-overlay.is-finale .omt-glow {
          opacity: 1;
          transform: scale(1.06);
        }

        .omt-dust-canvas {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          pointer-events: none;
          z-index: 1;
          opacity: 0;
          animation: omtDustFadeIn 2.2s ease forwards;
        }

        @keyframes omtDustFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        @keyframes omtCurtainIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        /* 右上角极简 × 图标按钮（无文字） */
        .omt-close-btn {
          position: fixed;
          top: max(18px, env(safe-area-inset-top));
          right: 18px;
          z-index: 10000;
          width: 34px;
          height: 34px;
          padding: 0;
          border: none;
          border-radius: 999px;
          background: rgba(245, 242, 235, 0.06);
          color: #D1CFC9;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          opacity: 0;
          animation: omtIconIn 0.8s ease 1.8s forwards;
          transition: opacity 0.25s ease, background 0.25s ease, transform 0.2s ease;
          -webkit-tap-highlight-color: transparent;
        }
        .omt-close-btn:hover,
        .omt-close-btn:active {
          opacity: 0.82 !important;
          background: rgba(245, 242, 235, 0.13);
        }
        .omt-close-btn:active {
          transform: scale(0.92);
        }

        @keyframes omtIconIn {
          from { opacity: 0; }
          to { opacity: 0.34; }
        }

        .omt-lines {
          position: relative;
          z-index: 2;
          width: 100%;
          max-width: 360px;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          gap: 22px;
          transition: opacity 1.1s ease, transform 1.1s ease;
        }
        .omt-lines.is-fading {
          opacity: 0;
          transform: translateY(-6px);
        }

        .omt-line {
          margin: 0;
          opacity: 0;
          animation-name: omtLineReveal;
          animation-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
          animation-fill-mode: both;
        }

        @keyframes omtLineReveal {
          from {
            opacity: 0;
            transform: translateY(8px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        .omt-line.is-title {
          font-family: Georgia, "Times New Roman", "Noto Serif SC", serif;
          font-style: italic;
          font-weight: 400;
          font-size: clamp(24px, 6.2vw, 30px);
          letter-spacing: 0.08em;
          color: #D4AF37;
          margin-bottom: 10px;
          text-shadow: 0 0 28px rgba(212, 175, 55, 0.22);
        }

        .omt-line.is-body {
          font-family: "Noto Serif SC", "Songti SC", "STSong", -apple-system, BlinkMacSystemFont, "PingFang SC", serif;
          font-weight: 300;
          font-size: clamp(16px, 4.3vw, 18px);
          line-height: 1.85;
          letter-spacing: 0.14em;
          color: rgba(245, 242, 235, 0.88);
        }

        .omt-line.is-finale {
          margin-top: 12px;
          font-family: "Noto Serif SC", "Songti SC", "STSong", -apple-system, BlinkMacSystemFont, "PingFang SC", serif;
          font-weight: 500;
          font-size: clamp(17px, 4.6vw, 20px);
          line-height: 1.85;
          letter-spacing: 0.16em;
          color: #FFFDF7;
          text-shadow: 0 0 24px rgba(212, 175, 55, 0.34);
        }

        /* ===== 20s 尾声电影感定格卡片 ===== */
        .omt-finale-card {
          position: relative;
          z-index: 2;
          width: 100%;
          max-width: 400px;
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
        }

        .omt-finale-kicker {
          margin: 0 0 18px;
          font-size: 11px;
          font-weight: 500;
          letter-spacing: 0.28em;
          color: rgba(212, 175, 55, 0.78);
          text-transform: uppercase;
          opacity: 0;
          animation: omtLineReveal 1.1s cubic-bezier(0.22, 1, 0.36, 1) 0.1s both;
        }

        .omt-finale-greeting {
          margin: 0;
          font-family: "Noto Serif SC", "Songti SC", "STSong", Georgia, serif;
          font-weight: 500;
          font-size: clamp(24px, 6.4vw, 30px);
          line-height: 1.72;
          letter-spacing: 0.22em;
          padding-left: 0.22em;
          color: #FFFDF7;
          text-shadow:
            0 0 28px rgba(212, 175, 55, 0.34),
            0 2px 14px rgba(0, 0, 0, 0.45);
          opacity: 0;
          animation: omtLineReveal 1.2s cubic-bezier(0.22, 1, 0.36, 1) both;
        }

        .omt-finale-greeting.is-line-1 {
          animation-delay: 0.45s;
        }

        .omt-finale-greeting.is-line-2 {
          animation-delay: 0.9s;
        }

        .omt-finale-sign-wrap {
          margin-top: 22px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
          opacity: 0;
          animation: omtLineReveal 1.1s cubic-bezier(0.22, 1, 0.36, 1) 1.55s both;
        }

        .omt-finale-sign-rule {
          width: 24px;
          height: 1px;
          background: linear-gradient(
            90deg,
            transparent,
            rgba(212, 175, 55, 0.48),
            transparent
          );
        }

        .omt-finale-sign {
          margin: 0;
          font-family: Georgia, "Times New Roman", "Noto Serif SC", serif;
          font-style: italic;
          font-size: 13.5px;
          letter-spacing: 0.16em;
          padding-left: 0.16em;
          color: rgba(212, 175, 55, 0.78);
          white-space: nowrap;
        }

        /* ===== 贴在墙上的纪念照片墙（最多 3 张，自然微倾） ===== */
        .omt-photo-wall {
          margin-top: 32px;
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 8px 0 4px;
          opacity: 0;
          animation: omtLineReveal 1.1s cubic-bezier(0.22, 1, 0.36, 1) 1.85s both;
        }

        .omt-wall-photo {
          position: relative;
          border: none;
          padding: 6px 6px 18px;
          background: #F7F2E8;
          border-radius: 3px;
          box-shadow:
            0 16px 34px rgba(0, 0, 0, 0.62),
            0 2px 6px rgba(0, 0, 0, 0.35);
          cursor: pointer;
          flex-shrink: 0;
          transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), box-shadow 0.28s ease;
          animation: omtPhotoStick 0.6s cubic-bezier(0.22, 1, 0.36, 1) backwards;
          -webkit-tap-highlight-color: transparent;
        }
        .omt-wall-photo:active {
          transform: scale(0.96) !important;
        }

        /* 顶部半透明暖金纸胶带效果 */
        .omt-wall-photo::before {
          content: "";
          position: absolute;
          top: -6px;
          left: 50%;
          width: 30px;
          height: 10px;
          transform: translateX(-50%) rotate(-2deg);
          background: rgba(235, 217, 173, 0.44);
          border-radius: 1px;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
          pointer-events: none;
        }

        .omt-wall-photo img {
          display: block;
          width: 100%;
          aspect-ratio: 4 / 4.4;
          object-fit: cover;
          border-radius: 1px;
          background: #1c1917;
        }

        /* 1 张：居中轻微斜贴 */
        .omt-photo-wall[data-count="1"] .omt-wall-photo {
          width: 138px;
          transform: rotate(-2.5deg);
        }

        /* 2 张：左右微倾并列 */
        .omt-photo-wall[data-count="2"] {
          gap: 14px;
        }
        .omt-photo-wall[data-count="2"] .omt-wall-photo {
          width: 122px;
        }
        .omt-photo-wall[data-count="2"] .omt-wall-photo:nth-child(1) {
          transform: rotate(-4.8deg) translateY(3px);
        }
        .omt-photo-wall[data-count="2"] .omt-wall-photo:nth-child(2) {
          transform: rotate(3.6deg) translateY(-3px);
        }
        .omt-photo-wall[data-count="2"] .omt-wall-photo:nth-child(2)::before {
          transform: translateX(-50%) rotate(3deg);
        }

        /* 3 张：错落贴墙，中间略高 */
        .omt-photo-wall[data-count="3"] .omt-wall-photo {
          width: min(108px, 29vw);
        }
        .omt-photo-wall[data-count="3"] .omt-wall-photo:nth-child(1) {
          transform: rotate(-6.2deg) translateY(8px);
          margin-right: -6px;
          z-index: 1;
        }
        .omt-photo-wall[data-count="3"] .omt-wall-photo:nth-child(2) {
          transform: rotate(1.3deg) translateY(-5px);
          z-index: 3;
        }
        .omt-photo-wall[data-count="3"] .omt-wall-photo:nth-child(2)::before {
          transform: translateX(-50%) rotate(2deg);
        }
        .omt-photo-wall[data-count="3"] .omt-wall-photo:nth-child(3) {
          transform: rotate(5.6deg) translateY(6px);
          margin-left: -6px;
          z-index: 2;
        }
        .omt-photo-wall[data-count="3"] .omt-wall-photo:nth-child(3)::before {
          transform: translateX(-50%) rotate(-3deg);
        }

        @keyframes omtPhotoStick {
          from {
            opacity: 0;
            filter: blur(2px);
          }
          to {
            opacity: 1;
            filter: blur(0);
          }
        }

        /* 左上角极简淡灰相机入口（与右上角 × 完全对称） */
        .omt-camera-btn {
          position: fixed;
          top: max(18px, env(safe-area-inset-top));
          left: 18px;
          z-index: 10000;
          width: 34px;
          height: 34px;
          padding: 0;
          border: none;
          border-radius: 999px;
          background: rgba(245, 242, 235, 0.06);
          color: #D1CFC9;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          opacity: 0;
          animation: omtIconIn 0.9s ease 2.0s forwards;
          transition: opacity 0.25s ease, background 0.25s ease, transform 0.2s ease;
          -webkit-tap-highlight-color: transparent;
        }
        .omt-camera-btn:hover,
        .omt-camera-btn:active {
          opacity: 0.82 !important;
          background: rgba(245, 242, 235, 0.13);
        }
        .omt-camera-btn:active {
          transform: scale(0.92);
        }
        .omt-camera-btn.is-uploading {
          opacity: 0.65 !important;
          animation: omtCameraPulse 1s ease-in-out infinite;
          cursor: wait;
        }

        .omt-camera-error {
          position: fixed;
          top: calc(max(18px, env(safe-area-inset-top)) + 42px);
          left: 18px;
          z-index: 10000;
          margin: 0;
          font-size: 11px;
          letter-spacing: 0.06em;
          color: rgba(253, 164, 175, 0.85);
          white-space: nowrap;
        }

        @keyframes omtCameraPulse {
          0%, 100% { opacity: 0.35; transform: scale(0.96); }
          50% { opacity: 0.85; transform: scale(1.04); }
        }

        /* 大图拍立得放大浮层（含覆膜珠光高亮、扫光与轻微 3D 摆动，不翻转） */
        .omt-lightbox {
          position: fixed;
          inset: 0;
          z-index: 10002;
          background: rgba(8, 7, 6, 0.84);
          backdrop-filter: blur(8px);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 24px;
          animation: omtCurtainIn 0.25s ease both;
        }
        .omt-lightbox-stage {
          width: min(306px, 84vw);
          perspective: 1000px;
          touch-action: none;
        }
        .omt-lightbox-tilt {
          width: 100%;
          transform-style: preserve-3d;
          transition: transform 0.22s ease-out;
          transform: rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
        }
        .omt-lightbox-sway {
          width: 100%;
          animation: omtPolaroidSway 5.6s ease-in-out infinite;
          transform-style: preserve-3d;
        }
        @keyframes omtPolaroidSway {
          0%, 100% {
            transform: rotateZ(-1.2deg) rotateY(-3.5deg);
          }
          50% {
            transform: rotateZ(1.2deg) rotateY(3.5deg);
          }
        }
        .omt-lightbox-frame {
          position: relative;
          background: #F9F5EC;
          padding: 13px 13px 26px;
          border-radius: 7px;
          box-shadow:
            0 24px 64px rgba(0, 0, 0, 0.72),
            0 0 0 1px rgba(255, 255, 255, 0.45) inset;
          overflow: hidden;
        }
        .omt-lightbox-sheen {
          position: absolute;
          inset: 0;
          border-radius: 7px;
          pointer-events: none;
          z-index: 3;
          opacity: var(--sheen-opacity, 0);
          transition: opacity 0.35s ease;
          background:
            radial-gradient(
              circle 195px at var(--sheen-x, 50%) var(--sheen-y, 50%),
              rgba(255, 255, 255, 0.56) 0%,
              rgba(255, 245, 224, 0.24) 38%,
              rgba(255, 255, 255, 0) 72%
            ),
            linear-gradient(
              118deg,
              transparent 30%,
              rgba(255, 255, 255, 0.3) 48%,
              rgba(244, 225, 178, 0.16) 54%,
              transparent 70%
            );
          mix-blend-mode: soft-light;
        }
        .omt-lightbox-sweep {
          position: absolute;
          inset: 0;
          border-radius: 7px;
          overflow: hidden;
          pointer-events: none;
          z-index: 4;
        }
        .omt-lightbox-sweep::after {
          content: "";
          position: absolute;
          top: -10%;
          left: 0;
          width: 48%;
          height: 120%;
          background: linear-gradient(
            90deg,
            transparent 0%,
            rgba(255, 255, 255, 0.48) 50%,
            transparent 100%
          );
          animation: omtPolaroidSweep 1.35s cubic-bezier(0.22, 1, 0.36, 1) 0.35s 1 both;
        }
        @keyframes omtPolaroidSweep {
          0% {
            transform: translateX(-140%) skewX(-22deg);
            opacity: 0;
          }
          20% {
            opacity: 0.78;
          }
          80% {
            opacity: 0.55;
          }
          100% {
            transform: translateX(170%) skewX(-22deg);
            opacity: 0;
          }
        }
        @keyframes omtPolaroidDevelop {
          0% {
            filter: brightness(1.45) contrast(0.7) saturate(0.3) blur(4px);
            opacity: 0.8;
          }
          100% {
            filter: brightness(1) contrast(1) saturate(1) blur(0);
            opacity: 1;
          }
        }
        .omt-lightbox-photo-box {
          border-radius: 3px;
          overflow: hidden;
          background: #1c1917;
        }
        .omt-lightbox-photo-box img {
          display: block;
          width: 100%;
          aspect-ratio: 4 / 4.6;
          max-height: 60dvh;
          object-fit: cover;
          animation: omtPolaroidDevelop 0.95s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        .omt-lightbox-caption {
          margin-top: 13px;
          padding: 0 2px;
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 12px;
          font-family: Georgia, "Times New Roman", "Noto Serif SC", serif;
          color: rgba(76, 5, 25, 0.68);
        }
        .omt-lightbox-date {
          font-size: 11px;
          letter-spacing: 0.1em;
          opacity: 0.78;
          white-space: nowrap;
        }
        .omt-lightbox-sign {
          font-size: 12px;
          font-style: italic;
          letter-spacing: 0.08em;
          white-space: nowrap;
        }
        .omt-lightbox-actions {
          margin-top: 22px;
          min-height: 34px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .omt-delete-icon-btn {
          width: 34px;
          height: 34px;
          padding: 0;
          border: none;
          border-radius: 999px;
          background: rgba(245, 242, 235, 0.05);
          color: #D1CFC9;
          opacity: 0.26;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          transition: opacity 0.25s ease, background 0.25s ease, transform 0.2s ease;
          -webkit-tap-highlight-color: transparent;
        }
        .omt-delete-icon-btn:hover,
        .omt-delete-icon-btn:active {
          opacity: 0.78;
          background: rgba(245, 242, 235, 0.12);
        }
        .omt-delete-confirm-bar {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          animation: omtCurtainIn 0.2s ease both;
        }
        .omt-delete-confirm-btn {
          padding: 6px 14px;
          border-radius: 999px;
          border: 1px solid rgba(251, 113, 133, 0.42);
          background: rgba(190, 18, 60, 0.24);
          color: rgba(255, 228, 230, 0.92);
          font-size: 12px;
          letter-spacing: 0.08em;
          cursor: pointer;
          transition: background 0.2s ease, opacity 0.2s ease;
        }
        .omt-delete-confirm-btn:disabled {
          opacity: 0.5;
          cursor: wait;
        }
        .omt-delete-cancel-btn {
          padding: 6px 12px;
          border-radius: 999px;
          border: none;
          background: rgba(245, 242, 235, 0.08);
          color: rgba(245, 242, 235, 0.65);
          font-size: 12px;
          letter-spacing: 0.08em;
          cursor: pointer;
        }
      `}</style>

      <div className="omt-glow" aria-hidden="true" />
      {phase === "finale" && (
        <canvas ref={dustCanvasRef} className="omt-dust-canvas" />
      )}

      {/* 右上角极简 × 图标 */}
      <button
        type="button"
        className="omt-close-btn"
        onClick={onClose}
        aria-label="关闭"
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3.5 3.5 L12.5 12.5 M12.5 3.5 L3.5 12.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </button>

      {phase !== "finale" ? (
        <div className={`omt-lines ${phase === "fading" ? "is-fading" : ""}`}>
          {REVEAL_LINES.map((line, idx) => (
            <p
              key={idx}
              className={`omt-line is-${line.variant}`}
              style={{
                animationDelay: line.delay,
                animationDuration: line.duration,
              }}
            >
              {line.text}
            </p>
          ))}
        </div>
      ) : (
        <>
          <div className="omt-finale-card">
            <p className="omt-finale-kicker">{kickerText}</p>
            <p className="omt-finale-greeting is-line-1">新年快乐</p>
            <p className="omt-finale-greeting is-line-2">周年快乐</p>
            <div className="omt-finale-sign-wrap">
              <span className="omt-finale-sign-rule" aria-hidden="true" />
              <p className="omt-finale-sign">{signature || "wool & meiyi"}</p>
            </div>

            {wallSelfies.length > 0 && (
              <div
                className="omt-photo-wall"
                data-count={wallSelfies.length}
                style={justUploaded ? { animationDelay: "0s" } : undefined}
                aria-label="现场纪念照片墙"
              >
                {wallSelfies.map((item) => {
                  const src = buildMediaUrl(item.filename);
                  return (
                    <button
                      key={item.id || item.filename}
                      type="button"
                      className="omt-wall-photo"
                      onClick={() =>
                        setPreviewSelfie({
                          id: item.id,
                          filename: item.filename,
                          src,
                        })
                      }
                      aria-label="放大查看合照"
                    >
                      <img src={src} alt="纪念自拍" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 左上角极简淡灰相机入口（与右上角 × 对称，点击调起原生前置摄像头） */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="user"
            onChange={handleFileChange}
            style={{ display: "none" }}
          />
          <button
            type="button"
            className={`omt-camera-btn ${uploading ? "is-uploading" : ""}`}
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            aria-label="拍一张纪念自拍"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M4.5 8.5 C4.5 7.4 5.4 6.5 6.5 6.5 H8.4 L9.7 4.7 C10.1 4.2 10.6 4 11.2 4 H12.8 C13.4 4 13.9 4.2 14.3 4.7 L15.6 6.5 H17.5 C18.6 6.5 19.5 7.4 19.5 8.5 V17.5 C19.5 18.6 18.6 19.5 17.5 19.5 H6.5 C5.4 19.5 4.5 18.6 4.5 17.5 V8.5 Z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <circle
                cx="12"
                cy="13"
                r="3.2"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
          </button>
          {uploadError && <p className="omt-camera-error">{uploadError}</p>}
        </>
      )}

      {previewSelfie && (
        <div
          className="omt-lightbox"
          onClick={() => setPreviewSelfie(null)}
          role="dialog"
          aria-modal="true"
          aria-label="查看自拍大图"
        >
          <div
            className="omt-lightbox-stage"
            onClick={(e) => e.stopPropagation()}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
              const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
              updateLightboxSheen(nx, ny);
            }}
            onPointerLeave={resetLightboxSheen}
            onPointerCancel={resetLightboxSheen}
          >
            <div ref={lightboxCardRef} className="omt-lightbox-tilt">
              <div className="omt-lightbox-sway">
                <div className="omt-lightbox-frame">
                  <div key={`sweep-${previewSelfie.src}`} className="omt-lightbox-sweep" />
                  <div className="omt-lightbox-sheen" />
                  <div className="omt-lightbox-photo-box">
                    <img key={previewSelfie.src} src={previewSelfie.src} alt="纪念自拍大图" />
                  </div>
                  <div className="omt-lightbox-caption">
                    <span className="omt-lightbox-date">
                      {formattedDate || "1ST ANNIVERSARY"}
                    </span>
                    <span className="omt-lightbox-sign">
                      {signature || "wool & meiyi"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {onDeleteSelfie && previewSelfie.id != null && (
            <div
              className="omt-lightbox-actions"
              onClick={(e) => e.stopPropagation()}
            >
              {!confirmDelete ? (
                <button
                  type="button"
                  className="omt-delete-icon-btn"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="移除这张照片"
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M4.5 7 H19.5 M9.5 7 V5 C9.5 4.4 9.9 4 10.5 4 H13.5 C14.1 4 14.5 4.4 14.5 5 V7 M7 7 L7.8 18.6 C7.9 19.4 8.5 20 9.3 20 H14.7 C15.5 20 16.1 19.4 16.2 18.6 L17 7"
                      stroke="currentColor"
                      strokeWidth="1.45"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>
              ) : (
                <div className="omt-delete-confirm-bar">
                  <button
                    type="button"
                    className="omt-delete-confirm-btn"
                    onClick={handleConfirmDelete}
                    disabled={deleting}
                  >
                    {deleting ? "移除中…" : "确认移除"}
                  </button>
                  <button
                    type="button"
                    className="omt-delete-cancel-btn"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                  >
                    取消
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
