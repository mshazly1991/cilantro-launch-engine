"use client";

import { useState, useTransition } from "react";
import type { WebResearch } from "@/lib/types";

/** Cited web findings: every line links to its source and shows its date (integrity rule 7). */
export function ResearchBlock({ research }: { research: WebResearch }) {
  return (
    <div className="mt-3 rounded-xl bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">Web research</p>
        <span className="rounded-full bg-teal px-2.5 py-0.5 text-[11px] font-semibold text-cream">AI draft · cited</span>
      </div>
      {research.summary && <p className="mt-1">{research.summary}</p>}
      <ul className="mt-2 space-y-2">
        {research.findings.map((f) => (
          <li key={`${f.url}|${f.text}`} className="border-t border-coffee/10 pt-2">
            <p>{f.text}</p>
            <p className="text-xs text-muted">
              <a href={f.url} target="_blank" rel="noopener noreferrer" className="underline">
                {f.title}
              </a>{" "}
              · {f.date}
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">
        Source: web search by Claude ({research.model}) on {research.at.slice(0, 10)}, cost USD {research.costUsd.toFixed(2)}. Check the links before relying on them.
      </p>
    </div>
  );
}

/** Runs research on request and says what happened (including "AI not connected"). */
export function ResearchButton({ run, label }: { run: () => Promise<{ ok: boolean; message: string }>; label: string }) {
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string>();
  return (
    <div className="mt-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await run();
            setMessage(r.message);
          })
        }
        className="rounded-full border border-coffee px-4 py-1.5 text-sm font-semibold text-coffee hover:bg-butter disabled:opacity-60"
      >
        {pending ? "Searching the web…" : label}
      </button>
      {message && (
        <p role="status" className="mt-1 text-xs text-muted">
          {message}
        </p>
      )}
    </div>
  );
}
