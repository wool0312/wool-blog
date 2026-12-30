"use client";

import { useEffect, useRef, useState } from "react";
import { animate, scrambleText } from "animejs";
import LoveOverloadEffect from "./LoveOverloadEffect.jsx";

export default function ResultCard({ result, onOpenHistory }) {
  const cardRef = useRef(null);
  const scoreRef = useRef(null);
  const scoreGridRef = useRef(null);
  const [overloadActive, setOverloadActive] = useState(false);

  const isEasterEgg = Boolean(result?.easter_egg);
  const hasMemojiEgg = Boolean(result?.easter_egg_type);

  useEffect(() => {
    animate(cardRef.current, {
      opacity: [0, 1],
      translateY: [24, 0],
      duration: 700,
      ease: "outBack",
    });
  }, []);

  useEffect(() => {
    if (!result || isEasterEgg || !scoreRef.current) return;
    if (!hasMemojiEgg) {
      (scoreGridRef.current || scoreRef.current).scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
    animate(scoreRef.current, {
      innerHTML: scrambleText({ chars: "0-9" }),
      duration: 900,
    });
  }, [result, isEasterEgg, hasMemojiEgg]);

  useEffect(() => {
    setOverloadActive(isEasterEgg);
  }, [isEasterEgg, result]);

  return (
    <>
      <article ref={cardRef} className="panel panel-half lab-panel result-panel card">
        <div className="panel-heading panel-heading-row">
          <div>
            <p className="section-kicker">结果区</p>
            <h3>分析结果</h3>
          </div>
          <button type="button" className="ghost-button" onClick={onOpenHistory}>
            历史记录
          </button>
        </div>

        {result ? (
          <div className="result-stack">
            <div className="result-item">
              <span>原文</span>
              <p>{result.text}</p>
            </div>
            <div className="result-item">
              <span>拼音</span>
              <p>{result.pinyin}</p>
            </div>
            <div ref={scoreGridRef} className="result-grid">
              <div className="result-badge">
                <span>情感分数</span>
                <strong data-score ref={scoreRef}>
                  {isEasterEgg ? "∞" : result.score}
                </strong>
              </div>
              <div className="result-badge">
                <span>情感判断</span>
                <strong>{result.label}</strong>
              </div>
            </div>
          </div>
        ) : (
          <div className="result-empty">
            <p>分析结果会显示在这里。</p>
          </div>
        )}
      </article>

      <LoveOverloadEffect
        active={overloadActive}
        triggerKey={result?.created_at || result?.text}
        cardRef={cardRef}
        scoreRef={scoreRef}
        unlockPath={result?.unlock_path || "/love"}
        eggMessage={result?.egg_message || "检测到专属暗号，秘密空间已为你开启"}
        onRestore={() => setOverloadActive(false)}
      />
    </>
  );
}