"use client";

// 文字实验室的"输入区"卡片。这一节给"开始分析"接上了后端：
// 点按钮就把输入的文字 POST 给 /api/analyze，拿到结果通过 onResult 交给父组件。
// 请求出问题时用 try/catch 接住，在按钮上方给一行提示，不让界面无声失效。
// 本地开发从 .env.local 读取后端地址；生产环境留空时通过同域 /api 访问。
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "";

export default function InputCard({ onResult, inputRef, clearSignal }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (clearSignal > 0) {
      setText("");
      setError("");
      inputRef?.current?.focus();
    }
  }, [clearSignal, inputRef]);

  async function handleAnalyze() {
    setError("");

    try {
      const res = await fetch(`${API}/api/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ text }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.detail || `分析失败：${res.status}`);
      }

      onResult(await res.json());
    } catch (error) {
      setError(error.message);
    }
  }

  return (
    <article className="panel panel-half lab-panel card">
      <div className="panel-heading">
        <p className="section-kicker">输入区</p>
        <h3>贴一段中文</h3>
      </div>
      <form className="lab-form" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="text-input">文本内容</label>
        <textarea
          ref={inputRef}
          id="text-input"
          rows="8"
          placeholder="输入任何你想说的话。"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {/* state 现身：text 一变，这行数字自动跟着变 */}
        <p className="lab-count">已输入 {text.length} 字</p>
        {error && <p className="lab-error">{error}</p>}
        <button className="primary-button" type="button" onClick={handleAnalyze}>
          开始分析
        </button>
      </form>
    </article>
  );
}
