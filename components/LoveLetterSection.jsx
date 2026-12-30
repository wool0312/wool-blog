"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { animate, stagger } from "animejs";

const HOLD_MS = 1000;
const RING_R = 45;
const RING_C = 2 * Math.PI * RING_R;

function getTodayDotDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}.${m}.${day}`;
}

// 安全震动：避免未交互时触发 Chrome [Intervention] 报错
function safeVibrate(pattern) {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  if (navigator.userActivation && !navigator.userActivation.hasActive) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    // 忽略不支持的设备
  }
}

function loadImageFromUrl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// 将签字板笔迹按实际内容裁切为紧凑透明 PNG，避免写偏或写太小
function exportTrimmedSignature(canvas) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;

  const pad = Math.round(Math.max(width, height) * 0.03);
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(width - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(height - sy, maxY - minY + 1 + pad * 2);

  const out = document.createElement("canvas");
  out.width = sw;
  out.height = sh;
  const outCtx = out.getContext("2d");
  if (!outCtx) return null;
  outCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return out.toDataURL("image/png");
}

export default function LoveLetterSection({
  letter = {},
  startDate = "",
  title = "一周年纪念",
  onTicketSaved,
}) {
  const [sealPhase, setSealPhase] = useState("sealed"); // sealed | opening | opened
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);

  const [stampedDate, setStampedDate] = useState(null);
  const [signModalOpen, setSignModalOpen] = useState(false);
  const [hasDrawn, setHasDrawn] = useState(false);
  const [signatureImgUrl, setSignatureImgUrl] = useState(null);
  const [exportImgUrl, setExportImgUrl] = useState(null);
  const [mounted, setMounted] = useState(false);

  const holdRafRef = useRef(null);
  const holdStartRef = useRef(0);
  const letterPaperRef = useRef(null);
  const hasExportedRef = useRef(false);
  const notifiedSavedRef = useRef(false);
  const signCanvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef(null);
  const lastMidRef = useRef(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (holdRafRef.current) cancelAnimationFrame(holdRafRef.current);
    };
  }, []);

  // 拆封后用 animejs 逐段浮现情书与票根
  useEffect(() => {
    if (sealPhase !== "opened" || !letterPaperRef.current) return;
    const targets = letterPaperRef.current.querySelectorAll("[data-letter-anim]");
    if (targets.length === 0) return;

    animate(targets, {
      opacity: [0, 1],
      translateY: [16, 0],
      duration: 820,
      delay: stagger(220),
      ease: "outCubic",
    });
  }, [sealPhase]);

  function startHold(e) {
    if (sealPhase !== "sealed") return;
    e.preventDefault();
    setIsHolding(true);
    holdStartRef.current = performance.now();
    safeVibrate(12);

    function tick(now) {
      const elapsed = now - holdStartRef.current;
      const p = Math.min(elapsed / HOLD_MS, 1);
      setHoldProgress(p);

      if (p < 1) {
        holdRafRef.current = requestAnimationFrame(tick);
      } else {
        holdRafRef.current = null;
        setIsHolding(false);
        safeVibrate([24, 32, 18]);
        setSealPhase("opening");
        setTimeout(() => setSealPhase("opened"), 520);
      }
    }

    holdRafRef.current = requestAnimationFrame(tick);
  }

  function cancelHold() {
    if (sealPhase !== "sealed") return;
    if (holdRafRef.current) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    setIsHolding(false);
    setHoldProgress(0);
  }

  // 打开签字弹窗时初始化高分屏 Canvas
  useEffect(() => {
    if (!signModalOpen) return;
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 2, 3);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.strokeStyle = "#6b122c";
      ctx.lineWidth = 2.8;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }
    setHasDrawn(false);
    drawingRef.current = false;
    lastPointRef.current = null;
    lastMidRef.current = null;
  }, [signModalOpen]);

  function getCanvasPoint(e) {
    const canvas = signCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  function handleSignPointerDown(e) {
    const canvas = signCanvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    const pt = getCanvasPoint(e);
    drawingRef.current = true;
    lastPointRef.current = pt;
    lastMidRef.current = pt;
    setHasDrawn(true);

    // 轻点也能落墨
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#6b122c";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function handleSignPointerMove(e) {
    if (!drawingRef.current) return;
    const canvas = signCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!ctx || !lastPointRef.current || !lastMidRef.current) return;
    e.preventDefault();

    const pt = getCanvasPoint(e);
    const mid = {
      x: (lastPointRef.current.x + pt.x) / 2,
      y: (lastPointRef.current.y + pt.y) / 2,
    };
    ctx.beginPath();
    ctx.moveTo(lastMidRef.current.x, lastMidRef.current.y);
    ctx.quadraticCurveTo(lastPointRef.current.x, lastPointRef.current.y, mid.x, mid.y);
    ctx.stroke();

    lastPointRef.current = pt;
    lastMidRef.current = mid;
  }

  function handleSignPointerUp(e) {
    if (!drawingRef.current) return;
    const ctx = signCanvasRef.current?.getContext("2d");
    if (ctx && lastMidRef.current && lastPointRef.current) {
      ctx.beginPath();
      ctx.moveTo(lastMidRef.current.x, lastMidRef.current.y);
      ctx.lineTo(lastPointRef.current.x, lastPointRef.current.y);
      ctx.stroke();
    }
    drawingRef.current = false;
    lastPointRef.current = null;
    lastMidRef.current = null;
    try {
      signCanvasRef.current?.releasePointerCapture?.(e.pointerId);
    } catch {
      // 忽略释放异常
    }
  }

  function handleClearSignature() {
    const canvas = signCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    setHasDrawn(false);
  }

  function handleConfirmSignature() {
    const canvas = signCanvasRef.current;
    const trimmed = canvas ? exportTrimmedSignature(canvas) : null;
    if (!trimmed) return;
    setSignatureImgUrl(trimmed);
    setSignModalOpen(false);
    safeVibrate(28);
    setStampedDate(getTodayDotDate());
  }

  function handleStamp() {
    if (stampedDate) return;
    safeVibrate(14);
    setSignModalOpen(true);
  }

  async function handleExportTicket() {
    const W = 1080;
    const H = 560;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");

    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, "#fff1f2");
    bgGrad.addColorStop(0.5, "#ffe4e6");
    bgGrad.addColorStop(1, "#fdf2f8");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const padX = 64;
    const padY = 64;
    const cardW = W - padX * 2;
    const cardH = H - padY * 2;
    const r = 24;
    const notchR = 26;
    const notchY = padY + cardH / 2;

    function traceTicketPath() {
      ctx.beginPath();
      ctx.moveTo(padX + r, padY);
      ctx.lineTo(padX + cardW - r, padY);
      ctx.quadraticCurveTo(padX + cardW, padY, padX + cardW, padY + r);
      ctx.lineTo(padX + cardW, notchY - notchR);
      ctx.arc(padX + cardW, notchY, notchR, -Math.PI / 2, Math.PI / 2, true);
      ctx.lineTo(padX + cardW, padY + cardH - r);
      ctx.quadraticCurveTo(padX + cardW, padY + cardH, padX + cardW - r, padY + cardH);
      ctx.lineTo(padX + r, padY + cardH);
      ctx.quadraticCurveTo(padX, padY + cardH, padX, padY + cardH - r);
      ctx.lineTo(padX, notchY + notchR);
      ctx.arc(padX, notchY, notchR, Math.PI / 2, -Math.PI / 2, true);
      ctx.lineTo(padX, padY + r);
      ctx.quadraticCurveTo(padX, padY, padX + r, padY);
      ctx.closePath();
    }

    ctx.save();
    ctx.shadowColor = "rgba(159, 18, 57, 0.14)";
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    traceTicketPath();
    const cardGrad = ctx.createLinearGradient(padX, padY, padX + cardW, padY + cardH);
    cardGrad.addColorStop(0, "#fffdf9");
    cardGrad.addColorStop(1, "#fff5f7");
    ctx.fillStyle = cardGrad;
    ctx.fill();
    ctx.restore();

    traceTicketPath();
    ctx.strokeStyle = "rgba(253, 164, 175, 0.75)";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const splitX = padX + cardW * 0.67;
    ctx.save();
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = "rgba(225, 29, 72, 0.25)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(splitX, padY + 26);
    ctx.lineTo(splitX, padY + cardH - 26);
    ctx.stroke();
    ctx.restore();

    const leftX = padX + 54;
    ctx.fillStyle = "#e11d48";
    ctx.font = "700 18px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText("1ST ANNIVERSARY · ADMIT TWO", leftX, padY + 68);

    ctx.fillStyle = "#4c0519";
    ctx.font = '700 44px "Noto Serif SC", "Songti SC", Georgia, serif';
    ctx.fillText(title || "一周年纪念电子票根", leftX, padY + 136);

    ctx.fillStyle = "#9f1239";
    ctx.font = "500 22px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(`SINCE ${startDate || "2025"}   ·   ${letter?.ticket_no || "NO.0001"}`, leftX, padY + 188);

    ctx.strokeStyle = "rgba(253, 164, 175, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(leftX, padY + 236);
    ctx.lineTo(splitX - 42, padY + 236);
    ctx.stroke();

    ctx.fillStyle = "#6b7280";
    ctx.font = '400 22px "Noto Serif SC", "Songti SC", Georgia, serif';
    const rawQuote = (letter?.ticket_quote || letter?.paragraphs?.[0] || "谢谢你陪我走过这一年。").trim();
    const previewLine = rawQuote.length > 22 ? `${rawQuote.slice(0, 22)}…` : rawQuote;
    ctx.fillText(`“${previewLine}”`, leftX, padY + 292);

    ctx.fillStyle = "#9f1239";
    ctx.font = '600 24px "Noto Serif SC", "Songti SC", Georgia, serif';
    ctx.fillText(`—— ${letter?.signature || "永远偏爱你的某人"}`, leftX, padY + 356);

    const rightCx = splitX + (padX + cardW - splitX) / 2;
    const rightCy = padY + cardH / 2;

    if (stampedDate) {
      const stampCy = signatureImgUrl ? rightCy - 46 : rightCy;
      const stampR = signatureImgUrl ? 84 : 96;

      ctx.save();
      ctx.translate(rightCx, stampCy);
      ctx.rotate((-12 * Math.PI) / 180);

      ctx.strokeStyle = "rgba(190, 18, 60, 0.82)";
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(0, 0, stampR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(190, 18, 60, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, stampR - 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(190, 18, 60, 0.86)";
      ctx.textAlign = "center";
      ctx.font = "800 16px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText("★ VALIDATED ★", 0, -23);

      ctx.font = '700 22px "Noto Serif SC", "Songti SC", serif';
      ctx.fillText("一周年已核销", 0, 9);

      ctx.font = "700 15px ui-monospace, SFMono-Regular, monospace";
      ctx.fillText(stampedDate, 0, 40);
      ctx.restore();

      if (signatureImgUrl) {
        try {
          const sigImg = await loadImageFromUrl(signatureImgUrl);
          const maxSigW = 200;
          const maxSigH = 74;
          const scale = Math.min(maxSigW / sigImg.width, maxSigH / sigImg.height, 1);
          const drawW = sigImg.width * scale;
          const drawH = sigImg.height * scale;
          const sigCy = rightCy + 102;

          // 签字区细线
          ctx.save();
          ctx.strokeStyle = "rgba(159, 18, 57, 0.22)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(rightCx - 98, sigCy + 36);
          ctx.lineTo(rightCx + 98, sigCy + 36);
          ctx.stroke();

          // 亲笔手写签名
          ctx.translate(rightCx, sigCy);
          ctx.rotate((-3 * Math.PI) / 180);
          ctx.drawImage(sigImg, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();

          ctx.save();
          ctx.fillStyle = "rgba(159, 18, 57, 0.52)";
          ctx.textAlign = "center";
          ctx.font = "600 12px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.fillText("SIGNED BY HOLDER", rightCx, sigCy + 55);
          ctx.restore();
        } catch {
          // 签名图加载失败时不影响票根导出
        }
      }
    }

    hasExportedRef.current = true;
    setExportImgUrl(canvas.toDataURL("image/png"));
  }

  function handleCloseExportModal() {
    setExportImgUrl(null);
    if (hasExportedRef.current && !notifiedSavedRef.current) {
      notifiedSavedRef.current = true;
      onTicketSaved?.();
    }
  }

  return (
    <div style={{ width: "100%", maxWidth: "400px", position: "relative" }}>
      <style>{`
        /* ===== 极简美术纸信封 ===== */
        .love-envelope-card {
          position: relative;
          width: 100%;
          min-height: 280px;
          border-radius: 16px;
          background: linear-gradient(165deg, #fffefb 0%, #fff7f8 100%);
          border: 1px solid rgba(225, 29, 72, 0.14);
          box-shadow:
            0 18px 44px rgba(136, 19, 55, 0.09),
            inset 0 0 0 8px rgba(255, 255, 255, 0.65),
            inset 0 0 0 9px rgba(225, 29, 72, 0.07);
          overflow: hidden;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 40px 24px 32px;
          box-sizing: border-box;
          transition: opacity 0.5s ease, transform 0.5s cubic-bezier(0.22, 1, 0.36, 1), filter 0.5s ease;
        }
        .love-envelope-card.is-opening {
          opacity: 0;
          transform: translateY(-16px) scale(1.03);
          filter: blur(5px);
        }
        .love-envelope-crease {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 150px;
          pointer-events: none;
        }

        /* ===== 手工勃艮第火漆印 ===== */
        .love-wax-btn {
          position: relative;
          width: 100px;
          height: 100px;
          padding: 0;
          border: none;
          background: transparent;
          cursor: pointer;
          touch-action: none;
          user-select: none;
          -webkit-user-select: none;
          -webkit-touch-callout: none;
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 2;
        }
        .love-wax-svg {
          width: 78px;
          height: 78px;
          filter: drop-shadow(0 8px 16px rgba(107, 15, 42, 0.28));
          transition: transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), filter 0.22s ease;
        }
        .love-wax-btn.is-holding .love-wax-svg {
          transform: scale(0.93);
          filter: drop-shadow(0 4px 18px rgba(217, 119, 6, 0.42));
        }
        .love-wax-ring {
          position: absolute;
          inset: 0;
          transform: rotate(-90deg);
          pointer-events: none;
        }

        /* ===== 电子票根核销区与红墨印章 ===== */
        .love-stamp-slot {
          position: relative;
          flex-shrink: 0;
          width: 82px;
          height: 82px;
          border-radius: 50%;
          border: 1.5px dashed rgba(225, 29, 72, 0.35);
          background: rgba(255, 241, 242, 0.5);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          padding: 0;
          color: #9f1239;
          transition: background 0.2s ease, transform 0.2s ease;
        }
        .love-stamp-slot:active {
          transform: scale(0.94);
        }
        .love-stamp-slot.is-stamped {
          border-color: transparent;
          background: transparent;
          cursor: default;
        }
        @keyframes stampImpact {
          0% {
            opacity: 0;
            transform: rotate(-12deg) scale(2.15);
            filter: blur(2px);
          }
          65% {
            opacity: 0.96;
            transform: rotate(-12deg) scale(0.92);
            filter: blur(0);
          }
          100% {
            opacity: 0.9;
            transform: rotate(-12deg) scale(1);
          }
        }
        .love-ink-stamp {
          width: 80px;
          height: 80px;
          border-radius: 50%;
          border: 2.5px solid rgba(190, 18, 60, 0.85);
          box-shadow: inset 0 0 0 2.5px rgba(255, 255, 255, 0.7), inset 0 0 0 4px rgba(190, 18, 60, 0.5);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          color: rgba(190, 18, 60, 0.88);
          text-align: center;
          line-height: 1.25;
          animation: stampImpact 0.34s cubic-bezier(0.22, 1, 0.36, 1) forwards;
          mix-blend-mode: multiply;
          pointer-events: none;
        }
        .love-save-ticket-btn {
          margin-top: 14px;
          background: rgba(255, 255, 255, 0.72);
          border: 1px solid rgba(253, 164, 175, 0.75);
          color: #9f1239;
          border-radius: 999px;
          padding: 7px 16px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          backdrop-filter: blur(8px);
          transition: opacity 0.2s ease, transform 0.2s ease;
        }
        .love-save-ticket-btn:active {
          transform: scale(0.96);
        }
        .love-stub-right {
          display: flex;
          flex-direction: column;
          align-items: center;
          flex-shrink: 0;
        }
        .love-stub-sig {
          margin-top: -4px;
          max-width: 92px;
          max-height: 32px;
          object-fit: contain;
          mix-blend-mode: multiply;
          transform: rotate(-4deg);
          pointer-events: none;
          animation: loveSigIn 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.16s both;
        }
        @keyframes loveSigIn {
          from { opacity: 0; transform: rotate(-4deg) translateY(4px) scale(0.94); }
          to { opacity: 0.92; transform: rotate(-4deg) translateY(0) scale(1); }
        }
      `}</style>

      {/* 状态 A：极简美术纸信封 + 手工火漆印 */}
      {sealPhase !== "opened" ? (
        <div className={`love-envelope-card ${sealPhase === "opening" ? "is-opening" : ""}`}>
          {/* 极细 V 形信封折痕线 */}
          <svg
            className="love-envelope-crease"
            viewBox="0 0 400 150"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M 10 10 L 200 132 L 390 10"
              fill="none"
              stroke="rgba(190, 18, 60, 0.14)"
              strokeWidth="1.2"
            />
          </svg>

          <p
            className="love-serif"
            style={{
              margin: "0 0 26px",
              fontSize: "15px",
              color: "#6b1d33",
              letterSpacing: "0.14em",
              position: "relative",
              zIndex: 2,
            }}
          >
            {letter?.greeting ? `致 ${letter.greeting.replace(/[：:]/g, "")}` : "一封写给你的信"}
          </p>

          <button
            type="button"
            className={`love-wax-btn ${isHolding ? "is-holding" : ""}`}
            aria-label="长按拆开火漆印"
            onPointerDown={startHold}
            onPointerUp={cancelHold}
            onPointerLeave={cancelHold}
            onPointerCancel={cancelHold}
            onContextMenu={(e) => e.preventDefault()}
          >
            {/* 极细香槟金进度环 */}
            <svg className="love-wax-ring" width="100" height="100" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r={RING_R}
                fill="none"
                stroke="rgba(180, 83, 9, 0.14)"
                strokeWidth="1.5"
              />
              <circle
                cx="50"
                cy="50"
                r={RING_R}
                fill="none"
                stroke="#d97706"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={RING_C}
                strokeDashoffset={RING_C * (1 - holdProgress)}
              />
            </svg>

            {/* 天然熔蜡边缘 + 内凹压环 + 细线爱心 */}
            <svg className="love-wax-svg" viewBox="0 0 100 100" aria-hidden="true">
              <defs>
                <radialGradient id="waxBodyGrad" cx="35%" cy="30%" r="70%">
                  <stop offset="0%" stopColor="#a61c3c" />
                  <stop offset="62%" stopColor="#7c122d" />
                  <stop offset="100%" stopColor="#4f091c" />
                </radialGradient>
              </defs>
              {/* 微微不规则的手工火漆外轮廓 */}
              <path
                d="M50 8 C64 7, 79 13, 86 26 C93 38, 93 55, 87 68 C81 82, 66 91, 51 92 C35 93, 21 86, 13 73 C6 60, 7 42, 14 28 C21 15, 36 9, 50 8 Z"
                fill="url(#waxBodyGrad)"
              />
              {/* 内凹压印细环 */}
              <circle
                cx="50"
                cy="50"
                r="31"
                fill="none"
                stroke="rgba(254, 243, 199, 0.34)"
                strokeWidth="1.2"
              />
              <circle
                cx="50"
                cy="50"
                r="27"
                fill="none"
                stroke="rgba(45, 5, 16, 0.45)"
                strokeWidth="1"
              />
              {/* 极简烫金细线爱心 */}
              <path
                d="M50 61.5 C49.5 61.1, 36.5 52.8, 36.5 44.6 C36.5 40.3, 39.8 37.2, 43.8 37.2 C46.6 37.2, 48.9 38.8, 50 41 C51.1 38.8, 53.4 37.2, 56.2 37.2 C60.2 37.2, 63.5 40.3, 63.5 44.6 C63.5 52.8, 50.5 61.1, 50 61.5 Z"
                fill="none"
                stroke="rgba(254, 243, 199, 0.88)"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <p
            style={{
              margin: "20px 0 0",
              fontSize: "11px",
              color: "#9f1239",
              opacity: isHolding ? 0.9 : 0.55,
              letterSpacing: "0.22em",
            }}
          >
            {isHolding ? "正在拆封…" : "长按 1 秒拆信"}
          </p>
        </div>
      ) : (
        /* 状态 B：拆封后的信纸 + 可核销电子票根 */
        <div ref={letterPaperRef} style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div className="love-letter-wrap" style={{ width: "100%" }}>
            <div className="love-letter-paper">
              <p className="love-letter-greeting love-serif" data-letter-anim style={{ opacity: 0 }}>
                {letter?.greeting}
              </p>
              {(letter?.paragraphs || []).map((p, idx) => (
                <p key={idx} className="love-letter-p love-serif" data-letter-anim style={{ opacity: 0 }}>
                  {p}
                </p>
              ))}
              <p className="love-letter-sign love-serif" data-letter-anim style={{ opacity: 0 }}>
                —— {letter?.signature}
              </p>
            </div>

            <div
              className="love-ticket-stub"
              data-letter-anim
              style={{ opacity: 0, alignItems: "center", gap: "12px" }}
            >
              <div style={{ flex: 1, textAlign: "left" }}>
                <div className="love-ticket-title">一周年纪念电子票根</div>
                <div className="love-ticket-sub">ADMIT TWO · SINCE {startDate}</div>
                <div
                  className="love-ticket-no"
                  style={{ marginTop: "6px", display: "inline-block" }}
                >
                  {letter?.ticket_no}
                </div>
              </div>

              <div className="love-stub-right">
                <button
                  type="button"
                  className={`love-stamp-slot ${stampedDate ? "is-stamped" : ""}`}
                  onClick={handleStamp}
                  aria-label={stampedDate ? "已核销" : "轻点核销盖章"}
                >
                  {stampedDate ? (
                    <div className="love-ink-stamp">
                      <span style={{ fontSize: "8px", fontWeight: 800, letterSpacing: "0.06em" }}>
                        VALIDATED
                      </span>
                      <span className="love-serif" style={{ fontSize: "11px", fontWeight: 700, margin: "2px 0" }}>
                        一周年已核销
                      </span>
                      <span style={{ fontSize: "8px", fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>
                        {stampedDate}
                      </span>
                    </div>
                  ) : (
                    <>
                      <span style={{ fontSize: "15px", opacity: 0.7 }}>✦</span>
                      <span style={{ fontSize: "10px", fontWeight: 600, opacity: 0.75, marginTop: "2px" }}>
                        轻点核销
                      </span>
                    </>
                  )}
                </button>
                {stampedDate && signatureImgUrl && (
                  <img
                    src={signatureImgUrl}
                    alt="手写签名"
                    className="love-stub-sig"
                  />
                )}
              </div>
            </div>
          </div>

          {stampedDate && (
            <button
              type="button"
              className="love-save-ticket-btn"
              onClick={handleExportTicket}
            >
              ↓ 保存纪念票根
            </button>
          )}
        </div>
      )}

      {/* 亲笔手写签字弹窗：Portal 挂到 body 保证始终居中 */}
      {mounted &&
        signModalOpen &&
        createPortal(
          <div
            onClick={() => setSignModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="签下你的名字完成核销"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9000,
              background: "rgba(38, 6, 18, 0.74)",
              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px",
              boxSizing: "border-box",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "relative",
                width: "min(360px, 100%)",
                borderRadius: "22px",
                background: "linear-gradient(165deg, #fffefb 0%, #fff6f8 100%)",
                border: "1px solid rgba(253, 164, 175, 0.75)",
                boxShadow: "0 24px 60px rgba(38, 6, 18, 0.36)",
                padding: "24px 20px 20px",
                boxSizing: "border-box",
                textAlign: "center",
              }}
            >
              <button
                type="button"
                onClick={() => setSignModalOpen(false)}
                aria-label="关闭签字框"
                style={{
                  position: "absolute",
                  top: "14px",
                  right: "14px",
                  width: "30px",
                  height: "30px",
                  borderRadius: "999px",
                  border: "none",
                  background: "rgba(159, 18, 57, 0.08)",
                  color: "#881337",
                  fontSize: "16px",
                  lineHeight: 1,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                ×
              </button>

              <p
                style={{
                  margin: "0 0 6px",
                  fontSize: "10px",
                  fontWeight: 700,
                  letterSpacing: "0.24em",
                  color: "#e11d48",
                }}
              >
                SIGN TO VALIDATE
              </p>
              <h3
                className="love-serif"
                style={{
                  margin: "0 0 16px",
                  fontSize: "18px",
                  fontWeight: 700,
                  color: "#4c0519",
                  letterSpacing: "0.04em",
                }}
              >
                签下你的名字，完成核销
              </h3>

              <div
                style={{
                  position: "relative",
                  width: "100%",
                  height: "156px",
                  borderRadius: "14px",
                  background: "#fffdfb",
                  border: "1px dashed rgba(225, 29, 72, 0.32)",
                  overflow: "hidden",
                }}
              >
                {/* 底部引导签字线 */}
                <div
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    left: "20px",
                    right: "20px",
                    bottom: "32px",
                    height: "1px",
                    background: "rgba(159, 18, 57, 0.14)",
                    pointerEvents: "none",
                  }}
                />
                {!hasDrawn && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "13px",
                      color: "rgba(159, 18, 57, 0.32)",
                      letterSpacing: "0.1em",
                      pointerEvents: "none",
                    }}
                  >
                    用手指在这里写下签名…
                  </span>
                )}
                <canvas
                  ref={signCanvasRef}
                  onPointerDown={handleSignPointerDown}
                  onPointerMove={handleSignPointerMove}
                  onPointerUp={handleSignPointerUp}
                  onPointerCancel={handleSignPointerUp}
                  style={{
                    display: "block",
                    width: "100%",
                    height: "100%",
                    touchAction: "none",
                    cursor: "crosshair",
                  }}
                />
              </div>

              <div
                style={{
                  marginTop: "16px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                }}
              >
                <button
                  type="button"
                  onClick={handleClearSignature}
                  disabled={!hasDrawn}
                  style={{
                    padding: "9px 16px",
                    borderRadius: "999px",
                    border: "1px solid rgba(253, 164, 175, 0.85)",
                    background: "transparent",
                    color: "#9f1239",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: hasDrawn ? "pointer" : "not-allowed",
                    opacity: hasDrawn ? 0.9 : 0.4,
                  }}
                >
                  重写
                </button>
                <button
                  type="button"
                  onClick={handleConfirmSignature}
                  disabled={!hasDrawn}
                  style={{
                    flex: 1,
                    padding: "10px 20px",
                    borderRadius: "999px",
                    border: "none",
                    background: "linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)",
                    color: "#ffffff",
                    fontSize: "13px",
                    fontWeight: 600,
                    letterSpacing: "0.04em",
                    cursor: hasDrawn ? "pointer" : "not-allowed",
                    opacity: hasDrawn ? 1 : 0.45,
                    boxShadow: hasDrawn ? "0 10px 22px rgba(225, 29, 72, 0.28)" : "none",
                  }}
                >
                  确认盖章核销
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 高清票根预览弹窗：通过 Portal 挂到 body，避免受外层 transform 影响而偏移 */}
      {mounted &&
        exportImgUrl &&
        createPortal(
          <div
            onClick={handleCloseExportModal}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 9000,
              background: "rgba(38, 6, 18, 0.8)",
              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "20px",
              boxSizing: "border-box",
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: "min(360px, 100%)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "14px",
              }}
            >
              <img
                src={exportImgUrl}
                alt="一周年纪念电子票根"
                style={{
                  width: "100%",
                  borderRadius: "14px",
                  boxShadow: "0 20px 50px rgba(0, 0, 0, 0.45)",
                  display: "block",
                }}
              />
              <p style={{ margin: 0, fontSize: "12px", color: "rgba(255, 241, 242, 0.85)" }}>
                长按上方票根图片即可保存到手机相册
              </p>
              <div style={{ display: "flex", gap: "12px" }}>
                <a
                  href={exportImgUrl}
                  download={`anniversary-ticket-${stampedDate || "1st"}.png`}
                  style={{
                    padding: "8px 18px",
                    borderRadius: "999px",
                    background: "#e11d48",
                    color: "#ffffff",
                    fontSize: "13px",
                    fontWeight: 600,
                    textDecoration: "none",
                  }}
                >
                  直接下载
                </a>
                <button
                  type="button"
                  onClick={handleCloseExportModal}
                  style={{
                    padding: "8px 18px",
                    borderRadius: "999px",
                    border: "1px solid rgba(255,255,255,0.35)",
                    background: "rgba(255,255,255,0.16)",
                    color: "#ffffff",
                    fontSize: "13px",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  关闭
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}