"use client";

import type { ReactNode } from "react";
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
    /(?<![A-Za-z0-9_\\/`$])([A-Za-z]_(?:\{[^{}\n]{1,12}\}|[A-Za-z0-9]{1,2})|\d+\^(?:\{[^{}\n]{1,12}\}|[A-Za-z0-9]{1,2})|[A-Za-z]\^(?:\{[^{}\n]{1,12}\}|[A-Za-z0-9]{1,2}))(?![A-Za-z0-9_])/g;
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
    /\$\$\$([\s\S]*?)\$\$\$|\$\$([\s\S]*?)\$\$|\\\[([\s\S]*?)\\\]|\\\(([\s\S]*?)\\\)|\$([^$\n]+?)\$|\*\*([^*]+)\*\*|`([^`]+)`|(https?:\/\/[^\s)>,]+)/g;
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
      const codeText = m[7];
      if (/^[A-Za-z]_(?:\{[^{}\n]{1,12}\}|[A-Za-z0-9]{1,2})$/.test(codeText.trim())) {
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
    } else if (m[8] !== undefined) {
      parts.push(
        <a
          key={`${prefix}-a-${i}`}
          href={m[8]}
          target="_blank"
          rel="noreferrer"
          className="break-all text-[var(--accent)] underline"
        >
          {m[8]}
        </a>
      );
    }
    lastIdx = m.index + m[0].length;
    i += 1;
  }

  if (lastIdx < text.length) {
    parts.push(...upgradeBareMathToken(text.slice(lastIdx), `${prefix}-tail`));
  }
  return parts;
}

export function CfRichBlock({ text, blockKey }: { text: string; blockKey: string }) {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;

  const segments: Array<{ type: "code" | "text"; content: string }> = [];
  const fenceRe = /```[a-zA-Z0-9_+-]*\n?([\s\S]*?)```/g;
  let last = 0;
  let fm: RegExpExecArray | null;
  while ((fm = fenceRe.exec(normalized)) !== null) {
    if (fm.index > last) {
      segments.push({ type: "text", content: normalized.slice(last, fm.index) });
    }
    segments.push({ type: "code", content: fm[1].trimEnd() });
    last = fm.index + fm[0].length;
  }
  if (last < normalized.length) {
    segments.push({ type: "text", content: normalized.slice(last) });
  }

  return (
    <div className="space-y-3">
      {segments.map((seg, sIdx) => {
        if (seg.type === "code") {
          return (
            <pre
              key={`${blockKey}-code-${sIdx}`}
              className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-[12px] leading-relaxed text-[var(--text)]"
            >
              {seg.content}
            </pre>
          );
        }

        const blocks = seg.content
          .split(/\n{2,}/)
          .map((b) => b.trim())
          .filter(Boolean);

        return blocks.map((block, bIdx) => {
          if (/^---+$/.test(block)) {
            return <hr key={`${blockKey}-${sIdx}-${bIdx}`} className="border-[var(--border)]" />;
          }

          if (block.startsWith("$$") && block.endsWith("$$") && block.length > 4) {
            return renderKatex(block.slice(2, -2), true, `${blockKey}-${sIdx}-${bIdx}-disp`);
          }

          const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
          if (lines.length === 1 && /^#{1,4}\s+/.test(lines[0])) {
            return (
              <h3
                key={`${blockKey}-${sIdx}-${bIdx}`}
                className="pt-1 text-[1.06em] font-bold text-[var(--text)]"
              >
                {renderCfInline(lines[0].replace(/^#{1,4}\s+/, ""), `${blockKey}-${sIdx}-${bIdx}-h`)}
              </h3>
            );
          }

          const isUnordered = lines.length > 0 && lines.every((l) => /^[-*•]\s+/.test(l));
          if (isUnordered) {
            return (
              <ul key={`${blockKey}-${sIdx}-${bIdx}`} className="list-disc space-y-1.5 pl-6">
                {lines.map((line, lIdx) => (
                  <li key={`${blockKey}-${sIdx}-${bIdx}-${lIdx}`}>
                    {renderCfInline(
                      line.replace(/^[-*•]\s+/, ""),
                      `${blockKey}-${sIdx}-${bIdx}-${lIdx}`
                    )}
                  </li>
                ))}
              </ul>
            );
          }

          const isOrdered = lines.length > 0 && lines.every((l) => /^\d+\.\s+/.test(l));
          if (isOrdered) {
            return (
              <ol key={`${blockKey}-${sIdx}-${bIdx}`} className="list-decimal space-y-1.5 pl-6">
                {lines.map((line, lIdx) => (
                  <li key={`${blockKey}-${sIdx}-${bIdx}-${lIdx}`}>
                    {renderCfInline(
                      line.replace(/^\d+\.\s+/, ""),
                      `${blockKey}-${sIdx}-${bIdx}-${lIdx}`
                    )}
                  </li>
                ))}
              </ol>
            );
          }

          return (
            <p key={`${blockKey}-${sIdx}-${bIdx}`}>
              {lines.map((line, lIdx) => (
                <span key={`${blockKey}-${sIdx}-${bIdx}-${lIdx}`}>
                  {renderCfInline(line, `${blockKey}-${sIdx}-${bIdx}-${lIdx}`)}
                  {lIdx < lines.length - 1 ? <br /> : null}
                </span>
              ))}
            </p>
          );
        });
      })}
    </div>
  );
}
