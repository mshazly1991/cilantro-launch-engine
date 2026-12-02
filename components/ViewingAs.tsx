"use client";

import { useTransition } from "react";
import { setViewAs } from "@/app/actions";

interface Option {
  id: string;
  label: string;
}

export function ViewingAs({ options, currentId }: { options: Option[]; currentId: string }) {
  const [pending, start] = useTransition();
  return (
    <label className="flex min-w-0 items-center gap-2 text-[13px] font-semibold">
      <span className="hidden sm:inline">Viewing as</span>
      <select
        aria-label="Viewing as"
        className="rounded-full! w-full max-w-[14rem] py-1.5! text-sm"
        value={currentId}
        disabled={pending}
        onChange={(e) => start(() => setViewAs(e.target.value))}
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
