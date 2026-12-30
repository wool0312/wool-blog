"use client";

import { useEffect, useRef, useState } from "react";

function normalizePollOption(opt, idx, item) {
  if (typeof opt === "string") {
    return {
      label: opt,
      reply: item.replies?.[idx] || item.reply || "",
    };
  }
  return {
    label: opt?.label || "",
    reply: opt?.reply || item.reply || "",
  };
}

export default function LoveQuizSlide({
  item,
  index,
  slideIndex,
  savedAnswer,
  onSaveAnswer,
  pickedChoice,
  onPickChoice,
}) {
  const type = item.type || "choice";
  const questionId = item.id || `quiz-${index}`;
  const quizNumber = String(index + 1).padStart(2, "0");

  // 开放题状态
  const [draft, setDraft] = useState(savedAnswer?.answer || "");
  const [isEditing, setIsEditing] = useState(!savedAnswer?.answer);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [nudgeLocked, setNudgeLocked] = useState(false);
  const textareaRef = useRef(null);

  // 无对错偏爱题的即时选中态
  const [pendingPollIdx, setPendingPollIdx] = useState(null);

  useEffect(() => {
    if (savedAnswer?.answer) {
      setDraft(savedAnswer.answer);
      setIsEditing(false);
    }
  }, [savedAnswer?.answer]);

  const isUnlocked = Boolean(savedAnswer?.answer);

  async function handleOpenSubmit(e) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || saving) return;

    setSaving(true);
    setError("");
    try {
      await onSaveAnswer({
        question_id: questionId,
        question: item.question || "",
        answer_type: "open",
        answer: trimmed,
      });
      setIsEditing(false);
    } catch (err) {
      setError(err?.message || "保存失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  function handleLockedCardClick() {
    if (isUnlocked) return;
    setNudgeLocked(true);
    textareaRef.current?.focus();
    setTimeout(() => setNudgeLocked(false), 420);
  }

  async function handlePollSelect(oIdx, opt) {
    if (saving) return;
    setPendingPollIdx(oIdx);
    setSaving(true);
    setError("");
    try {
      await onSaveAnswer({
        question_id: questionId,
        question: item.question || "",
        answer_type: "poll",
        answer: opt.label,
        option_index: oIdx,
      });
    } catch (err) {
      setPendingPollIdx(null);
      setError(err?.message || "保存失败，请稍后重试");
    } finally {
      setSaving(false);
    }
  }

  // ===== 题型 4：当面谈（纯问题卡片，无需写下） =====
  if (type === "talk") {
    return (
      <section
        className="love-slide"
        data-slide={`quiz-${index}`}
        data-slide-index={slideIndex}
      >
        <p className="love-kicker" data-anim style={{ opacity: 0 }}>
          QUIZ {quizNumber} · {item.badge || "FACE TO FACE"}
        </p>

        <div className="love-talk-card" data-anim style={{ opacity: 0 }}>
          <span className="love-talk-pill">✦ 当面聊聊</span>
          <h2 className="love-talk-question love-serif">{item.question}</h2>
          <div className="love-talk-divider" aria-hidden="true" />
          <p className="love-talk-hint">
            {item.hint || "这一题不用写下来，抬起头看着我，我们当面聊聊就好。"}
          </p>
        </div>
      </section>
    );
  }

  // ===== 题型 3：自由填空 + 双向翻牌揭晓 + 写入数据库 =====
  if (type === "open") {
    const hasMyAnswer = Boolean(item.my_answer);
    return (
      <section
        className="love-slide"
        data-slide={`quiz-${index}`}
        data-slide-index={slideIndex}
      >
        <p className="love-kicker" data-anim style={{ opacity: 0 }}>
          QUIZ {quizNumber} · {item.badge || "OPEN QUESTION"}
        </p>
        <h2
          className="love-heading love-serif"
          style={{ maxWidth: "380px", marginBottom: "20px", opacity: 0 }}
          data-anim
        >
          {item.question}
        </h2>

        <div className="love-open-wrap" data-anim style={{ opacity: 0 }}>
          {!isUnlocked || isEditing ? (
            <form className="love-open-form" onSubmit={handleOpenSubmit}>
              <textarea
                ref={textareaRef}
                className="love-open-textarea"
                rows={4}
                maxLength={2000}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={item.placeholder || "写下你此刻想说的话，哪怕只有一句…"}
                disabled={saving}
              />
              <div className="love-open-actions">
                <span className="love-open-count">{draft.trim().length} / 2000</span>
                <div className="love-open-btn-group">
                  {isUnlocked && (
                    <button
                      type="button"
                      className="love-open-cancel-btn"
                      onClick={() => {
                        setDraft(savedAnswer.answer);
                        setIsEditing(false);
                        setError("");
                      }}
                      disabled={saving}
                    >
                      取消
                    </button>
                  )}
                  <button
                    type="submit"
                    className="love-open-submit-btn"
                    disabled={!draft.trim() || saving}
                  >
                    {saving
                      ? "封存中…"
                      : isUnlocked
                        ? "保存修改"
                        : hasMyAnswer
                          ? "封存回答 · 翻牌"
                          : "封存回答"}
                  </button>
                </div>
              </div>
              {error && <p className="love-open-error">{error}</p>}
            </form>
          ) : (
            <div className="love-open-saved-card">
              <div className="love-open-saved-head">
                <span className="love-open-saved-tag">✦ 你的回答</span>
                <div className="love-open-saved-meta">
                  <span>已存入记忆</span>
                  <button
                    type="button"
                    className="love-open-edit-btn"
                    onClick={() => {
                      setDraft(savedAnswer.answer);
                      setIsEditing(true);
                      setError("");
                    }}
                  >
                    修改
                  </button>
                </div>
              </div>
              <p className="love-open-saved-body love-serif">{savedAnswer.answer}</p>
            </div>
          )}

          {isUnlocked && item.reply && !isEditing && (
            <div className="love-quiz-reply is-neutral" style={{ maxWidth: "100%", marginTop: "12px" }}>
              {item.reply}
            </div>
          )}
        </div>

        {/* 双向翻牌区：她提交后翻面解锁你的答案 */}
        {hasMyAnswer && (
          <div className="love-flip-scene" data-anim style={{ opacity: 0 }}>
            <div className={`love-flip-card ${isUnlocked ? "is-flipped" : ""} ${nudgeLocked ? "is-nudge" : ""}`}>
              <button
                type="button"
                className="love-flip-face is-front"
                onClick={handleLockedCardClick}
                aria-label="写下你的回答以解锁我的答案"
                tabIndex={isUnlocked ? -1 : 0}
              >
                <span className="love-flip-lock-icon" aria-hidden="true">🔒</span>
                <span className="love-flip-lock-title love-serif">
                  {item.my_label || "我的答案"}已封存
                </span>
                <span className="love-flip-lock-sub">
                  写下并提交你的回答后，翻牌揭晓我的这一页
                </span>
              </button>

              <div className="love-flip-face is-back" aria-hidden={!isUnlocked}>
                <div className="love-flip-back-head">
                  <span>✦ {item.my_label || "我的答案"}</span>
                  <span className="love-flip-unlocked-pill">已解锁</span>
                </div>
                <p className="love-flip-back-body love-serif">{item.my_answer}</p>
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  // ===== 题型 2：无对错的偏爱选择题（写入数据库） =====
  if (type === "poll") {
    const normalizedOptions = (item.options || []).map((opt, idx) =>
      normalizePollOption(opt, idx, item)
    );
    const savedIndex =
      typeof savedAnswer?.option_index === "number" &&
      savedAnswer.option_index >= 0 &&
      savedAnswer.option_index < normalizedOptions.length
        ? savedAnswer.option_index
        : savedAnswer?.answer
          ? normalizedOptions.findIndex((o) => o.label === savedAnswer.answer)
          : -1;
    const activeIdx = pendingPollIdx !== null ? pendingPollIdx : savedIndex >= 0 ? savedIndex : null;
    const activeOpt = activeIdx !== null ? normalizedOptions[activeIdx] : null;

    return (
      <section
        className="love-slide"
        data-slide={`quiz-${index}`}
        data-slide-index={slideIndex}
      >
        <p className="love-kicker" data-anim style={{ opacity: 0 }}>
          QUIZ {quizNumber} · {item.badge || "YOUR CHOICE"}
        </p>
        <h2
          className="love-heading love-serif"
          style={{ maxWidth: "360px", marginBottom: "24px", opacity: 0 }}
          data-anim
        >
          {item.question}
        </h2>
        <div className="love-quiz-box">
          {normalizedOptions.map((opt, oIdx) => (
            <button
              key={oIdx}
              type="button"
              data-anim
              style={{ opacity: 0 }}
              disabled={saving}
              onClick={() => handlePollSelect(oIdx, opt)}
              className={`love-quiz-opt ${activeIdx === oIdx ? "is-picked" : ""}`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {activeOpt && (
          <div className="love-quiz-reply is-neutral">
            <div>{activeOpt.reply || "已悄悄记下你的偏爱 ♡"}</div>
            <div className="love-quiz-saved-hint">
              {saving ? "正在记下你的选择…" : "✦ 已存入年度记忆"}
            </div>
          </div>
        )}
        {error && <p className="love-open-error">{error}</p>}
      </section>
    );
  }

  // ===== 题型 1：默认有对错的默契选择题 =====
  const isAnswered = pickedChoice !== undefined;
  const isRight = pickedChoice === item.answer_index;

  return (
    <section
      className="love-slide"
      data-slide={`quiz-${index}`}
      data-slide-index={slideIndex}
    >
      <p className="love-kicker" data-anim style={{ opacity: 0 }}>
        QUIZ {quizNumber}
      </p>
      <h2
        className="love-heading love-serif"
        style={{ maxWidth: "360px", marginBottom: "24px", opacity: 0 }}
        data-anim
      >
        {item.question}
      </h2>
      <div className="love-quiz-box">
        {(item.options || []).map((opt, oIdx) => (
          <button
            key={oIdx}
            type="button"
            data-anim
            style={{ opacity: 0 }}
            onClick={() => onPickChoice(oIdx)}
            className={`love-quiz-opt ${pickedChoice === oIdx ? "is-picked" : ""}`}
          >
            {opt}
          </button>
        ))}
      </div>
      {isAnswered && (
        <div className={`love-quiz-reply ${isRight ? "is-right" : "is-wrong"}`}>
          {isRight ? item.right_reply : item.wrong_reply}
        </div>
      )}
    </section>
  );
}
