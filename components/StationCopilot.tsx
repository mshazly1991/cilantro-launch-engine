"use client";

import { useState, useTransition } from "react";
import { askCopilotAction } from "@/app/actions";

type Result = Awaited<ReturnType<typeof askCopilotAction>>;
interface Turn {
  question: string;
  result: Result;
}

const SUGGESTIONS = ["How do I make it?", "What temperature should it be?", "When do I throw it away?", "Does it have nuts?"];

/** Station copilot: crew ask, it quotes the approved Training pack. Every question is logged. */
export function StationCopilot({ launchId }: { launchId: string }) {
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, start] = useTransition();

  function ask(q: string) {
    const text = q.trim();
    if (text.length < 3 || pending) return;
    setQuestion("");
    start(async () => {
      const result = await askCopilotAction(launchId, text);
      setTurns((t) => [{ question: text, result }, ...t].slice(0, 8));
    });
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
        className="flex gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder="Ask about this product"
          className="min-w-0 flex-1 text-base"
          dir="auto"
          aria-label="Your question"
        />
        <button disabled={pending} className="rounded-full bg-coffee px-5 py-2 text-base font-semibold text-cream hover:bg-maroon disabled:opacity-50">
          Ask
        </button>
      </form>
      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button key={s} onClick={() => ask(s)} disabled={pending} className="rounded-full bg-white px-3 py-1.5 text-[13px] font-semibold ring-1 ring-hairline hover:bg-butter">
            {s}
          </button>
        ))}
      </div>
      {pending && <p className="text-sm text-muted">Checking the Training pack…</p>}
      {turns.map((t, i) => (
        <div key={turns.length - i} className="space-y-2">
          <p className="ml-8 rounded-xl bg-butter px-3 py-2 text-sm font-semibold" dir="auto">
            {t.question}
          </p>
          {!t.result.ok ? (
            <p className="rounded-xl bg-white px-4 py-3 text-sm text-maroon">{t.result.error}</p>
          ) : t.result.answer.kind === "not_covered" ? (
            <div className="rounded-xl border-2 border-maroon bg-white px-4 py-3 text-sm">
              <p className="font-semibold text-maroon">{t.result.answer.text}</p>
            </div>
          ) : (
            <div className="rounded-xl bg-white px-4 py-3 text-sm shadow-card">
              <span className="mb-2 inline-flex rounded-full bg-teal px-2.5 py-0.5 text-[11px] font-semibold text-cream">
                {t.result.answer.source === "ai" ? "AI draft · quotes the pack" : "From the Training pack · not AI"}
              </span>
              <p className="mb-2">{t.result.answer.text}</p>
              <ul className="space-y-1.5">
                {t.result.answer.quotes.map((q, n) => (
                  <li key={n} className="border-l-4 border-sun pl-3">
                    &ldquo;{q.text}&rdquo; <span className="text-xs text-muted">({q.section})</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-muted">Source: approved Training pack, draft {t.result.answer.packDraft}.</p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
