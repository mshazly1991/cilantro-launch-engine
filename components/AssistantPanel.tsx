"use client";

import { useState, useTransition } from "react";
import { usePathname } from "next/navigation";
import { askAssistantAction } from "@/app/actions";
import { Markdown } from "@/components/Markdown";

type Answer = Awaited<ReturnType<typeof askAssistantAction>>;
interface Turn {
  question: string;
  answer: Answer;
}

const KIND_LABEL: Record<Answer["kind"], string> = {
  rules: "From the records · not AI",
  ai: "AI answer",
  not_connected: "AI not connected",
  capped: "AI paused",
};

const usd = (n: number) => `USD ${n.toFixed(2)}`;
const usdFine = (n: number) => `USD ${n < 0.01 ? n.toFixed(4) : n.toFixed(3)}`;

/** "Ask the Launch Engine" on every page. Read and explain only; every question is logged with its cost. */
export function AssistantPanel({ viewer, allowance: initial }: { viewer: string; allowance: { capUsd: number; spentUsd: number } }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [allowance, setAllowance] = useState(initial);
  const [pending, start] = useTransition();
  const pathname = usePathname();
  const onLaunch = /^\/launches\/L-\d{3}/.test(pathname);
  const suggestions = ["What's waiting for me today?", ...(onLaunch ? ["Why is this launch blocked?"] : [])];

  function ask(q: string) {
    const text = q.trim();
    if (text.length < 3 || pending) return;
    setQuestion("");
    start(async () => {
      const answer = await askAssistantAction(text, pathname);
      setTurns((t) => [...t, { question: text, answer }].slice(-6));
      if (answer.allowance) setAllowance(answer.allowance);
    });
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-4 right-4 z-20 rounded-full bg-coffee px-5 py-3 text-sm font-semibold text-cream shadow-card transition hover:bg-maroon"
      >
        Ask the Launch Engine
      </button>
    );
  }

  return (
    <section
      aria-label="Ask the Launch Engine"
      className="fixed inset-x-4 bottom-4 z-20 flex max-h-[75vh] flex-col rounded-2xl bg-white shadow-card sm:left-auto sm:w-[400px]"
    >
      <header className="flex items-center justify-between gap-2 border-b border-hairline px-4 py-3">
        <div>
          <h2 className="font-sans! text-base font-bold">Ask the Launch Engine</h2>
          <p className="text-xs text-muted">Viewing as {viewer}. It explains; it never approves or changes anything.</p>
          <p className="text-xs text-muted">
            AI today: {usd(Math.min(allowance.spentUsd, allowance.capUsd))} of {usd(allowance.capUsd)}
          </p>
        </div>
        <button onClick={() => setOpen(false)} className="rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-hairline hover:bg-butter" aria-label="Close">
          Close
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
        {turns.length === 0 && <p className="text-sm text-muted">Ask about a launch, a gate, or what you need to do.</p>}
        {turns.map((t, i) => (
          <div key={i} className="space-y-2">
            <p className="ml-8 rounded-xl bg-butter px-3 py-2 text-sm font-semibold" dir="auto">
              {t.question}
            </p>
            <div className="rounded-xl bg-cream px-3 py-2">
              <span className="mb-1 inline-flex rounded-full bg-teal px-2.5 py-0.5 text-[11px] font-semibold text-cream">{KIND_LABEL[t.answer.kind]}</span>
              <Markdown source={t.answer.text} />
              {t.answer.sources.length > 0 && <p className="mt-2 text-xs text-muted">Sources: {t.answer.sources.join(" · ")}</p>}
              {t.answer.cost && (
                <p className="mt-1 text-xs text-muted">
                  Cost {usdFine(t.answer.cost.costUsd)} · {t.answer.cost.model}
                </p>
              )}
            </div>
          </div>
        ))}
        {pending && <p className="text-sm text-muted">Looking it up…</p>}
      </div>

      <div className="border-t border-hairline px-4 py-3">
        <div className="mb-2 flex flex-wrap gap-2">
          {suggestions.map((s) => (
            <button key={s} onClick={() => ask(s)} disabled={pending} className="rounded-full px-3 py-1 text-[13px] font-semibold ring-1 ring-hairline hover:bg-butter">
              {s}
            </button>
          ))}
        </div>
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
            maxLength={500}
            placeholder="Ask a question"
            className="min-w-0 flex-1"
            dir="auto"
            aria-label="Your question"
          />
          <button disabled={pending} className="rounded-full bg-coffee px-4 py-2 text-sm font-semibold text-cream hover:bg-maroon disabled:opacity-50">
            Ask
          </button>
        </form>
      </div>
    </section>
  );
}
