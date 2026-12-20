"use client";

import { useEffect, useRef, useState } from "react";
import { animate, scrambleText } from "animejs";
import LoveOverloadEffect from "./LoveOverloadEffect.jsx";

export default function ResultCard({ result, onOpenHistory }) {
  const cardRef = useRef(null);
  const scoreRef = useRef(null);
  const [overloadActive, setOverloadActive] = useState(false);

  const isEasterEgg = Boolean(result?.easter_egg);
  const original = result
    ? result.text
    : "今天的风很轻，适合把脑海里的想法慢慢写下来。";
  const pinyin = result ? result.pinyin : "jīn tiān de fēng hěn qīng …";
  const score = result ? result.score : 0.86;
  const label = result ? result.label : "偏积极";

  useEffect(() => {
    animate(cardRef.current, {
      opacity: [0, 1],
      translateY: [24, 0],
      duration: 700,
      ease: "outBack",
    });
    animate(scoreRef.current, {
      innerHTML: scrambleText({ chars: "0-9" }),
      duration: 1500,
    });
  }, []);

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

        <div className="result-stack">
          <div className="result-item">
            <span>原文</span>
            <p>{original}</p>
          </div>
          <div className="result-item">
            <span>拼音</span>
            <p>{pinyin}</p>
          </div>
          <div className="result-grid">
            <div className="result-badge">
              <span>情感分数</span>
              <strong data-score ref={scoreRef}>
                {isEasterEgg ? "∞" : score}
              </strong>
            </div>
            <div className="result-badge">
              <span>情感判断</span>
              <strong>{label}</strong>
            </div>
          </div>
        </div>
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