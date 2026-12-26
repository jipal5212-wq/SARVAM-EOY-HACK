"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import katex from "katex";
import "katex/dist/katex.min.css";

function renderKatex(expr: string, displayMode: boolean, key: string): ReactNode {
  try {
    const html = katex.renderToString(expr.trim(), {
      throwOnError: false,
      strict: false,
      displayMode,
    });
    if (displayMode) {
      return (
        <div
          key={key}
          className="my-2 overflow-x-auto text-center"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }
    return <span key={key} dangerouslySetInnerHTML={{ __html: html }} />;
  } catch {
    return (
      <span key={key} className="italic">
        {expr}
      </span>
    );
  }
}

function upgradeBareMathToken(text: string, prefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const bareMathRe =
    /(?<![A-Za-z0-9_\\/`$])([a-zA-Z]_(?:\{[^{}\n]{1,12}\}|[0-9ijkmn])|\d+\^(?:\{[^{}\n]{1,12}\}|[A-Za-z0-9]{1,2}))(?![A-Za-z0-9_])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = bareMathRe.exec(text)) !== null) {
    if (m.index > last) {
      nodes.push(text.slice(last, m.index));
    }
    nodes.push(renderKatex(m[1], false, `${prefix}-bm-${idx}`));
    last = m.index + m[0].length;
    idx += 1;
  }
  if (last < text.length) {
    nodes.push(text.slice(last));
  }
  return nodes;
}

export function renderCfInline(text: string, prefix: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRe =
    /\$\$\$([\s\S]*?)\$\$\$|\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\$(?!\s)([^$\n]+?)(?<!\s)\$|\*\*([\s\S]+?)\*\*|(?<!\*)\*(?!\s)([^*\n]+?)(?<!\s)\*(?!\*)|`([^`]+)`|(https?:\/\/[^\s)>,]+)/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  let i = 0;

  while ((m = tokenRe.exec(text)) !== null) {
    if (m.index > lastIdx) {
      parts.push(...upgradeBareMathToken(text.slice(lastIdx, m.index), `${prefix}-t-${i}`));
    }
    if (m[1] !== undefined) {
      parts.push(renderKatex(m[1], false, `${prefix}-k3-${i}`));
    } else if (m[2] !== undefined) {
      parts.push(renderKatex(m[2], false, `${prefix}-k2-${i}`));
    } else if (m[3] !== undefined) {
      parts.push(renderKatex(m[3], true, `${prefix}-kd-${i}`));
    } else if (m[4] !== undefined) {
      parts.push(renderKatex(m[4], false, `${prefix}-ki-${i}`));
    } else if (m[5] !== undefined) {
      parts.push(renderKatex(m[5], false, `${prefix}-k1-${i}`));
    } else if (m[6] !== undefined) {
      parts.push(
        <strong key={`${prefix}-b-${i}`} className="font-bold">
          {renderCfInline(m[6], `${prefix}-b-${i}`)}
        </strong>
      );
    } else if (m[7] !== undefined) {
      parts.push(
        <em key={`${prefix}-em-${i}`} className="italic">
          {renderCfInline(m[7], `${prefix}-em-${i}`)}
        </em>
      );
    } else if (m[8] !== undefined) {
      const codeText = m[8];
      if (/^[a-zA-Z]_(?:\{[^{}\n]{1,12}\}|[0-9ijkmn])$/.test(codeText.trim())) {
        parts.push(renderKatex(codeText.trim(), false, `${prefix}-cm-${i}`));
      } else {
        parts.push(
          <code
            key={`${prefix}-c-${i}`}
            className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1 py-0.5 font-mono text-[0.86em]"
          >
            {codeText}
          </code>
        );
      }
    } else if (m[9] !== undefined) {
      const rawUrl = m[9];
      const cleanedUrl = rawUrl.replace(/[.;:'"\]]+$/, "");
      const trailing = rawUrl.slice(cleanedUrl.length);
      parts.push(
        <a
          key={`${prefix}-a-${i}`}
          href={cleanedUrl}
          target="_blank"
          rel="noreferrer"
          className="break-all text-[var(--accent)] underline underline-offset-2"
        >
          {cleanedUrl}
        </a>
      );
      if (trailing) parts.push(trailing);
    }
    lastIdx = m.index + m[0].length;
    i += 1;
  }

  if (lastIdx < text.length) {
    parts.push(...upgradeBareMathToken(text.slice(lastIdx), `${prefix}-tail`));
  }
  return parts;
}

function CodeFence({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      return;
    }
  };
  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] font-sans">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-1 text-[10px] text-[var(--text-muted)]">
        <span className="font-mono uppercase">{lang || "code"}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 hover:text-[var(--text)]"
        >
          {copied ? <Check className="h-3 w-3 text-[var(--success)]" /> : <Copy className="h-3 w-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed text-[var(--text)]">
        {code}
      </pre>
    </div>
  );
}

function renderMixedBlock(block: string, blockKey: string): ReactNode[] {
  const trimmed = block.trim();
  if (!trimmed) return [];
  if (/^---+$/.test(trimmed)) {
    return [<hr key={`${blockKey}-hr`} className="border-[var(--border)]" />];
  }

  const tripleBlock = /^\$\$\$([\s\S]+?)\$\$\$$/.exec(trimmed);
  if (tripleBlock && !tripleBlock[1].includes("$$$")) {
    return [renderKatex(tripleBlock[1], true, `${blockKey}-disp3`)];
  }
  const doubleBlock = /^\$\$([^$]+)\$\$$/.exec(trimmed);
  if (doubleBlock) {
    return [renderKatex(doubleBlock[1], true, `${blockKey}-disp2`)];
  }

  const lines = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);
  const out: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (/^#{1,4}\s+/.test(line)) {
      out.push(
        <h3
          key={`${blockKey}-h-${i}`}
          className="pt-1 text-[1.05em] font-bold text-[var(--text)]"
        >
          {renderCfInline(line.replace(/^#{1,4}\s+/, ""), `${blockKey}-h-${i}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    if (/^[-*•]\s+/.test(line)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      out.push(
        <ul key={`${blockKey}-ul-${start}`} className="list-disc space-y-1.5 pl-6">
          {items.map((item, idx) => (
            <li key={`${blockKey}-ul-${start}-${idx}`}>
              {renderCfInline(item, `${blockKey}-ul-${start}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      out.push(
        <ol key={`${blockKey}-ol-${start}`} className="list-decimal space-y-1.5 pl-6">
          {items.map((item, idx) => (
            <li key={`${blockKey}-ol-${start}-${idx}`}>
              {renderCfInline(item, `${blockKey}-ol-${start}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    const para: string[] = [];
    const start = i;
    while (
      i < lines.length &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^[-*•]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i])
    ) {
      para.push(lines[i]);
      i += 1;
    }
    out.push(
      <p key={`${blockKey}-p-${start}`}>
        {para.map((pLine, idx) => (
          <span key={`${blockKey}-p-${start}-${idx}`}>
            {renderCfInline(pLine, `${blockKey}-p-${start}-${idx}`)}
            {idx < para.length - 1 ? <br /> : null}
          </span>
        ))}
      </p>
    );
  }

  return out;
}

export function CfRichBlock({ text, blockKey }: { text: string; blockKey: string }) {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;

  const segments: Array<{ type: "code" | "text"; lang?: string; content: string }> = [];
  const fenceRe = /```([^\n`]*)\n?([\s\S]*?)```/g;
  let last = 0;
  let fm: RegExpExecArray | null;
  while ((fm = fenceRe.exec(normalized)) !== null) {
    if (fm.index > last) {
      segments.push({ type: "text", content: normalized.slice(last, fm.index) });
    }
    segments.push({
      type: "code",
      lang: fm[1].trim().split(/\s+/)[0] || "",
      content: fm[2].trimEnd(),
    });
    last = fm.index + fm[0].length;
  }

  const tail = normalized.slice(last);
  if (tail) {
    const openIdx = tail.indexOf("```");
    if (openIdx !== -1) {
      if (openIdx > 0) {
        segments.push({ type: "text", content: tail.slice(0, openIdx) });
      }
      const afterFence = tail.slice(openIdx + 3);
      const nl = afterFence.indexOf("\n");
      const lang = nl === -1 ? "" : afterFence.slice(0, nl).trim().split(/\s+/)[0] || "";
      const code = nl === -1 ? afterFence.trim() : afterFence.slice(nl + 1).trimEnd();
      segments.push({ type: "code", lang, content: code });
    } else {
      segments.push({ type: "text", content: tail });
    }
  }

  return (
    <div className="space-y-3">
      {segments.map((seg, sIdx) => {
        if (seg.type === "code") {
          return (
            <CodeFence
              key={`${blockKey}-code-${sIdx}`}
              lang={seg.lang ?? ""}
              code={seg.content}
            />
          );
        }

        const blocks = seg.content
          .split(/\n{2,}/)
          .map((b) => b.trim())
          .filter(Boolean);

        return blocks.flatMap((block, bIdx) =>
          renderMixedBlock(block, `${blockKey}-${sIdx}-${bIdx}`)
        );
      })}
    </div>
  );
}
