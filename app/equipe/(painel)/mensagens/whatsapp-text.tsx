// Shows a text the way WhatsApp formats it: *bold*, _italic_, ~strike~, ```mono```, `code`,
// "- " and "1. " lists, "> " quotes, links and line breaks.
import type { ReactNode } from "react";

const INLINE = /(```[\s\S]+?```|`[^`\n]+`|\*[^*\s](?:[^*\n]*[^*\s])?\*|_[^_\s](?:[^_\n]*[^_\s])?_|~[^~\s](?:[^~\n]*[^~\s])?~|https?:\/\/[^\s<]+)/g;
function inline(text: string, key = ""): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    const k = `${key}${i}`;
    if (i % 2 === 0) return part;
    if (part.startsWith("```")) return <code key={k} className="font-mono text-[0.92em] whitespace-pre-wrap">{part.slice(3, -3)}</code>;
    if (part.startsWith("`")) return <code key={k} className="rounded bg-black/5 px-1 font-mono text-[0.92em]">{part.slice(1, -1)}</code>;
    if (part.startsWith("*")) return <strong key={k}>{inline(part.slice(1, -1), `${k}-`)}</strong>;
    if (part.startsWith("_")) return <em key={k}>{inline(part.slice(1, -1), `${k}-`)}</em>;
    if (part.startsWith("~")) return <s key={k}>{inline(part.slice(1, -1), `${k}-`)}</s>;
    return <span key={k} className="break-all text-sky-700 underline">{part}</span>;
  });
}

export function WhatsAppText({ text }: { text: string }) {
  const blocks: ReactNode[] = [], lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], list = /^(?:[-*] |(\d+)\. )/.exec(line);
    if (list) {
      const ordered = list[1] !== undefined, items: string[] = [], start = Number(list[1] ?? 1);
      for (; i < lines.length; i++) {
        const match = ordered ? /^\d+\. (.*)$/.exec(lines[i]) : /^[-*] (.*)$/.exec(lines[i]);
        if (!match) break;
        items.push(match[1]);
      }
      i--;
      const rows = items.map((item, n) => <li key={n}>{inline(item)}</li>);
      blocks.push(ordered ? <ol key={blocks.length} start={start} className="ml-5 list-decimal">{rows}</ol> : <ul key={blocks.length} className="ml-5 list-disc">{rows}</ul>);
    } else if (line.startsWith("> ")) blocks.push(<blockquote key={blocks.length} className="border-l-4 border-black/20 pl-2 text-black/60">{inline(line.slice(2))}</blockquote>);
    else blocks.push(<div key={blocks.length} className="min-h-[1.4em]">{inline(line)}</div>);
  }
  return <div className="text-sm leading-[1.4] break-words">{blocks}</div>;
}
