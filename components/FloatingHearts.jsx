"use client";

import { useEffect, useRef } from "react";

export default function FloatingHearts({ count = 14 }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;

    function resize() {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    const colors = ["#f43f5e", "#fb7185", "#fda4af"];
    const hearts = Array.from({ length: count }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      vy: 0.35 + Math.random() * 0.45,
      vx: (Math.random() - 0.5) * 0.25,
      size: 6 + Math.random() * 7,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 0.14 + Math.random() * 0.18,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.012 + Math.random() * 0.012,
    }));

    function drawHeart(x, y, size, color, alpha, rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      const s = size * 0.5;
      ctx.moveTo(0, s * 0.4);
      ctx.bezierCurveTo(-s, -s * 0.4, -s * 1.1, s * 0.9, 0, s * 1.6);
      ctx.bezierCurveTo(s * 1.1, s * 0.9, s, -s * 0.4, 0, s * 0.4);
      ctx.fill();
      ctx.restore();
    }

    let rafId = null;
    function tick() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      for (const h of hearts) {
        h.sway += h.swaySpeed;
        h.y += h.vy;
        h.x += h.vx + Math.sin(h.sway) * 0.28;

        if (h.y > window.innerHeight + 24) {
          h.y = -20;
          h.x = Math.random() * window.innerWidth;
        }
        drawHeart(h.x, h.y, h.size, h.color, h.alpha, Math.sin(h.sway) * 0.18);
      }

      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("resize", resize);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [count]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        width: "100%",
        height: "100%",
        zIndex: 1,
        pointerEvents: "none",
      }}
    />
  );
}