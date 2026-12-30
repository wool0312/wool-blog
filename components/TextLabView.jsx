"use client";

// 文字实验室页。这一节多了一件事：把历史记录显示出来。
// 历史放在弹窗里（而不是再加一张卡），点结果卡右上角的按钮才打开——
// 也是打开的那一刻才去请求 /api/history，没必要每次进页面都拉一遍。
import { useRef, useState } from "react";
import Nav from "./Nav.jsx";
import PageHeading from "./PageHeading.jsx";
import AnimatedCardGrid from "./AnimatedCardGrid.jsx";
import InputCard from "./InputCard.jsx";
import ResultCard from "./ResultCard.jsx";
import HistoryModal from "./HistoryModal.jsx";
import MemojiEggEffect, { SUPPORTED_MEMOJI_EGGS } from "./MemojiEggEffect.jsx";
import { textLab } from "../data/site.js";

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "";

export default function TextLabView() {
  const [result, setResult] = useState(null);
  const [memojiEgg, setMemojiEgg] = useState({
    active: false,
    eggType: "new_year_sheep",
    triggerId: 0,
    lines: [],
  });
  const [clearSignal, setClearSignal] = useState(0);
  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const inputRef = useRef(null);

  function handleResult(nextResult) {
    setResult(nextResult);
    const eggType = nextResult?.easter_egg_type;
    if (eggType && SUPPORTED_MEMOJI_EGGS.has(eggType)) {
      setMemojiEgg((prev) => ({
        active: true,
        eggType,
        triggerId: prev.triggerId + 1,
        lines: nextResult.egg_lines || [],
      }));
    }
  }

  function handleEggReply() {
    setMemojiEgg((prev) => ({ ...prev, active: false }));
    setClearSignal((n) => n + 1);
    inputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function openHistory() {
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryError("");
    try {
      const res = await fetch(`${API}/api/history`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`历史记录加载失败：${res.status}`);
      const items = await res.json();
      if (!Array.isArray(items)) throw new Error("历史记录返回格式异常");
      setHistory(items);
    } catch (error) {
      setHistoryError(error.message || "历史记录加载失败，请稍后重试。");
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <AnimatedCardGrid className="dashboard-grid">
      <article className="hero-stage panel-full">
        <Nav />
        <PageHeading title={textLab.heroTitle} subtitle={textLab.heroSubtitle} />
      </article>

      <InputCard onResult={handleResult} inputRef={inputRef} clearSignal={clearSignal} />
      <ResultCard result={result} onOpenHistory={openHistory} />

      <MemojiEggEffect
        active={memojiEgg.active}
        eggType={memojiEgg.eggType}
        triggerId={memojiEgg.triggerId}
        lines={memojiEgg.lines}
        onClose={() => setMemojiEgg((prev) => ({ ...prev, active: false }))}
        onReplyClick={handleEggReply}
      />

      <HistoryModal
        open={historyOpen}
        items={history}
        loading={historyLoading}
        error={historyError}
        onClose={() => setHistoryOpen(false)}
      />
    </AnimatedCardGrid>
  );
}
