"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** Submit button that shows a waiting label while the server action runs (agent calls can take a while). */
export function PendingButton({ children, pending, className }: { children: ReactNode; pending: string; className: string }) {
  const status = useFormStatus();
  return (
    <button className={className} disabled={status.pending} aria-busy={status.pending}>
      {status.pending ? pending : children}
    </button>
  );
}
