import type { ReactNode } from "react";

/** Renders **bold** inside a line. Everything else is plain text (no HTML is ever injected). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <b key={i}>{part.slice(2, -2)}</b> : part,
  );
}

type Block =
  | { kind: "h"; text: string }
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "check"; items: string[] };

function parse(md: string): Block[] {
  const blocks: Block[] = [];
  const push = (kind: "ul" | "ol" | "check", text: string) => {
    const last = blocks[blocks.length - 1];
    if (last && last.kind === kind) last.items.push(text);
    else blocks.push({ kind, items: [text] });
  };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^#{1,4}\s+(.*)$/))) blocks.push({ kind: "h", text: m[1] });
    else if ((m = line.match(/^[-*]\s+\[[ xX]?\]\s+(.*)$/))) push("check", m[1]);
    else if ((m = line.match(/^[-*]\s+(.*)$/))) push("ul", m[1]);
    else if ((m = line.match(/^\d+[.)]\s+(.*)$/))) push("ol", m[1]);
    else blocks.push({ kind: "p", text: line });
  }
  return blocks;
}

/** A small, safe markdown subset for agent drafts. dir="auto" keeps Arabic lines right-to-left. */
export function Markdown({ source }: { source: string }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {parse(source).map((b, i) => {
        switch (b.kind) {
          case "h":
            return (
              <h4 key={i} className="pt-2 font-sans text-[15px] font-bold first:pt-0">
                {inline(b.text)}
              </h4>
            );
          case "p":
            return (
              <p key={i} dir="auto">
                {inline(b.text)}
              </p>
            );
          case "ul":
            return (
              <ul key={i} className="list-disc space-y-1 pl-5">
                {b.items.map((t, j) => (
                  <li key={j} dir="auto">
                    {inline(t)}
                  </li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} className="list-decimal space-y-1 pl-5">
                {b.items.map((t, j) => (
                  <li key={j}>{inline(t)}</li>
                ))}
              </ol>
            );
          case "check":
            return (
              <ul key={i} className="space-y-1">
                {b.items.map((t, j) => (
                  <li key={j} className="flex gap-2">
                    <span aria-hidden className="mt-0.5 inline-block h-4 w-4 shrink-0 rounded border border-coffee" />
                    <span dir="auto">{inline(t)}</span>
                  </li>
                ))}
              </ul>
            );
        }
      })}
    </div>
  );
}
