import type { ReactNode } from "react";
import type { Category, Stage, Tier } from "@/lib/types";
import { CATEGORY_DOT, CATEGORY_LABEL, STAGE_LABEL, TIER_INFO } from "@/lib/labels";
import type { FinanceStatus } from "@/lib/agents/finance";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl bg-white p-5 shadow-card sm:p-6 ${className}`}>{children}</section>;
}

export function CardTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="font-sans! text-lg">{children}</h2>
      {aside}
    </div>
  );
}

const TIER_STYLE: Record<Tier, string> = {
  1: "bg-butter text-coffee ring-1 ring-hairline",
  2: "bg-sand text-coffee",
  3: "bg-coffee text-cream",
};

export function TierBadge({ tier }: { tier: Tier }) {
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-[13px] font-semibold ${TIER_STYLE[tier]}`}>
      Tier {tier} · {TIER_INFO[tier].name}
    </span>
  );
}

export function CategoryChip({ category }: { category: Category }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-cream px-3 py-1 text-[13px] font-semibold">
      <span className={`h-2 w-2 rounded-full ${CATEGORY_DOT[category]}`} aria-hidden />
      {CATEGORY_LABEL[category]}
    </span>
  );
}

export function StageChip({ stage }: { stage: Stage }) {
  return (
    <span className="inline-flex items-center rounded-full bg-peach/60 px-3 py-1 text-[13px] font-semibold">
      {STAGE_LABEL[stage]}
    </span>
  );
}

const FINANCE_CHIP: Record<FinanceStatus, { label: string; style: string }> = {
  pass: { label: "Finance ✓ Pass", style: "bg-butter text-teal ring-1 ring-hairline" },
  block: { label: "Finance ✕ Blocked", style: "bg-maroon text-cream" },
  overridden: { label: "Finance · Overridden", style: "bg-orange text-cream" },
  not_run: { label: "Finance · Not checked", style: "bg-cream text-muted" },
};

export function FinanceChip({ status }: { status: FinanceStatus }) {
  const c = FINANCE_CHIP[status];
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-[13px] font-semibold ${c.style}`}>{c.label}</span>
  );
}

export function Source({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-xs text-muted">Source: {children}</p>;
}

export const buttonClass =
  "inline-flex items-center justify-center rounded-full bg-coffee px-5 py-2 text-sm font-semibold text-cream transition hover:bg-maroon disabled:opacity-50";

export const ghostButtonClass =
  "inline-flex items-center justify-center rounded-full px-3 py-1 text-[13px] font-semibold ring-1 ring-hairline transition hover:bg-butter";
