import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { ViewingAs } from "@/components/ViewingAs";
import { getCurrentUser } from "@/lib/session";
import { assistantAllowance, listUsers, listWaiting, runTimers } from "@/lib/data/store";
import { ROLE_LABEL } from "@/lib/labels";
import { AssistantPanel } from "@/components/AssistantPanel";

export const metadata: Metadata = {
  title: "Launch Engine",
  description: "Cilantro's agentic product launch workflow",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Timed jobs (48-hour deadlock escalation, pilot-end reminders) run on each page load; each fires once and is logged.
  runTimers();
  const user = await getCurrentUser();
  const waiting = listWaiting(user).length;
  const options = listUsers().map((u) => ({ id: u.id, label: `${u.name} · ${ROLE_LABEL[u.role]}` }));
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;600;700&display=swap"
        />
      </head>
      <body>
        <header className="sticky top-0 z-10 border-b border-hairline bg-cream/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-8">
            <nav className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 sm:gap-x-5">
              <Link href="/" className="whitespace-nowrap font-display text-lg font-bold sm:text-xl">
                Launch Engine
              </Link>
              <Link href="/" className="hidden text-sm font-semibold hover:underline sm:inline">
                Portfolio
              </Link>
              <Link href="/waiting" className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold hover:underline">
                Waiting for you
                <span
                  aria-label={`${waiting} waiting`}
                  className={`min-w-6 rounded-full px-2 py-0.5 text-center text-[12px] font-bold ${waiting ? "bg-sun text-teal" : "bg-butter text-muted ring-1 ring-hairline"}`}
                >
                  {waiting}
                </span>
              </Link>
              <Link href="/ideas" className="whitespace-nowrap text-sm font-semibold hover:underline">
                Idea Inbox
              </Link>
              <Link href="/station" className="whitespace-nowrap text-sm font-semibold hover:underline">
                Station
              </Link>
              <Link href="/rules" className="whitespace-nowrap text-sm font-semibold hover:underline">
                Rules
              </Link>
              <Link href="/spot-check" className="whitespace-nowrap text-sm font-semibold hover:underline">
                Spot-check
              </Link>
              <Link href="/audit" className="whitespace-nowrap text-sm font-semibold hover:underline">
                Audit log
              </Link>
              <Link href="/users" className="whitespace-nowrap text-sm font-semibold hover:underline">
                Users
              </Link>
            </nav>
            <ViewingAs options={options} currentId={user.id} />
          </div>
        </header>
        <div className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-8">{children}</div>
        <AssistantPanel viewer={`${user.name} · ${ROLE_LABEL[user.role]}`} allowance={assistantAllowance(user)} />
      </body>
    </html>
  );
}
