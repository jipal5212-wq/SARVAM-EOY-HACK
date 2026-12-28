"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, FileEdit, Loader2, Play, ScanText } from "lucide-react";
import { CfRichBlock } from "./CfRichText";
import type { StructuredCfStatement } from "./soloTypes";

export interface ParsedCfExample {
  input: string;
  output: string;
}

export interface ParsedCfStatement {
  timeLimit: string | null;
  memoryLimit: string | null;
  inputType: string | null;
  outputType: string | null;
  body: string[];
  inputSection: string[];
  outputSection: string[];
  examples: ParsedCfExample[];
  noteSection: string[];
  structured: boolean;
}

function splitParagraphs(chunk: string): string[] {
  return chunk
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function parseCodeforcesStatement(raw: string): ParsedCfStatement {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    return {
      timeLimit: null,
      memoryLimit: null,
      inputType: null,
      outputType: null,
      body: [],
      inputSection: [],
      outputSection: [],
      examples: [],
      noteSection: [],
      structured: false,
    };
  }

  let working = normalized;
  const timeMatch = working.match(/time limit per test\s*[:\n]?\s*([^\n]+)/i);
  const memMatch = working.match(/memory limit per test\s*[:\n]?\s*([^\n]+)/i);
  const inputTypeMatch = working.match(/^input\s+(standard input|stdin|[a-z0-9_.-]+\.(?:in|txt))$/im);
  const outputTypeMatch = working.match(/^output\s+(standard output|stdout|[a-z0-9_.-]+\.(?:out|txt))$/im);

  if (timeMatch) working = working.replace(timeMatch[0], "");
  if (memMatch) working = working.replace(memMatch[0], "");
  if (inputTypeMatch) working = working.replace(inputTypeMatch[0], "");
  if (outputTypeMatch) working = working.replace(outputTypeMatch[0], "");

  const findHeading = (text: string, pat: RegExp, from: number = 0) => {
    const sub = text.slice(from);
    const m = pat.exec(sub);
    if (m && m.index !== undefined) {
      return { idx: from + m.index, end: from + m.index + m[0].length };
    }
    return null;
  };

  const inputHead = findHeading(working, /(?:^|\n)[ \t]*Input[ \t]*(?:\n|$)/i);
  const outputHead = findHeading(
    working,
    /(?:^|\n)[ \t]*Output[ \t]*(?:\n|$)/i,
    inputHead?.end ?? 0
  );
  const examplesHead = findHeading(
    working,
    /(?:^|\n)[ \t]*Examples?[ \t]*(?:\n|$)/i,
    outputHead?.end ?? inputHead?.end ?? 0
  );
  const noteHead = findHeading(
    working,
    /(?:^|\n)[ \t]*Notes?[ \t]*(?:\n|$)/i,
    examplesHead?.end ?? outputHead?.end ?? inputHead?.end ?? 0
  );

  const structured = Boolean(inputHead || outputHead || examplesHead);
  const bodyEnd =
    inputHead?.idx ?? outputHead?.idx ?? examplesHead?.idx ?? noteHead?.idx ?? working.length;
  const bodyRaw = working.slice(0, bodyEnd).trim();
  const inputRaw = inputHead
    ? working
        .slice(inputHead.end, outputHead?.idx ?? examplesHead?.idx ?? noteHead?.idx ?? working.length)
        .trim()
    : "";
  const outputRaw = outputHead
    ? working.slice(outputHead.end, examplesHead?.idx ?? noteHead?.idx ?? working.length).trim()
    : "";
  const examplesRaw = examplesHead
    ? working.slice(examplesHead.end, noteHead?.idx ?? working.length).trim()
    : "";
  const noteRaw = noteHead ? working.slice(noteHead.end).trim() : "";

  const examples: ParsedCfExample[] = [];
  if (examplesRaw) {
    const pairRe =
      /(?:^|\n)[ \t]*Input(?:[ \t]*\n?[ \t]*Copy|[ \t]*\(Copy\))?[ \t]*\n([\s\S]*?)Output(?:[ \t]*\n?[ \t]*Copy|[ \t]*\(Copy\))?[ \t]*\n([\s\S]*?)(?=\n[ \t]*Input(?:[ \t]*\n?[ \t]*Copy|[ \t]*\(Copy\))?[ \t]*\n|$)/gi;
    let m: RegExpExecArray | null;
    while ((m = pairRe.exec(examplesRaw)) !== null && examples.length < 10) {
      const inp = m[1].trim();
      const out = m[2].trim();
      if (inp || out) examples.push({ input: inp, output: out });
    }
  }

  return {
    timeLimit: timeMatch ? timeMatch[1].trim() : null,
    memoryLimit: memMatch ? memMatch[1].trim() : null,
    inputType: inputTypeMatch ? inputTypeMatch[1].trim() : "standard input",
    outputType: outputTypeMatch ? outputTypeMatch[1].trim() : "standard output",
    body: splitParagraphs(bodyRaw),
    inputSection: splitParagraphs(inputRaw),
    outputSection: splitParagraphs(outputRaw),
    examples,
    noteSection: splitParagraphs(noteRaw),
    structured,
  };
}

interface CodeforcesStatementProps {
  contestId: number;
  problemIndex: string;
  problemName: string;
  rating: number;
  url: string;
  tags: string[];
  tagsVisible: boolean;
  hiddenTagsLabel?: string;
  pastedStatement: string;
  structuredStatement: StructuredCfStatement | null;
  editorialStatus: "idle" | "preparing" | "ready" | "error";
  editorialHasStatement: boolean;
  editorialSource?: "dataset" | "web_search" | "llm" | null;
  fontSize: number;
  running?: boolean;
  scanning?: boolean;
  onFontSizeChange: (next: number) => void;
  onEditClick: () => void;
  onScanClick?: () => void;
  onRetryNotes: () => void;
  onRunExample: (example: ParsedCfExample) => void;
}

export function CodeforcesStatement({
  contestId,
  problemIndex,
  problemName,
  rating,
  url,
  tags,
  tagsVisible,
  hiddenTagsLabel = "Tags hidden until 20:00",
  pastedStatement,
  structuredStatement,
  editorialStatus,
  editorialHasStatement,
  editorialSource,
  fontSize,
  running = false,
  scanning = false,
  onFontSizeChange,
  onEditClick,
  onScanClick,
  onRetryNotes,
  onRunExample,
}: CodeforcesStatementProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showTags, setShowTags] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const usingPasted = pastedStatement.trim().length > 0;
  const parsedPasted = usingPasted ? parseCodeforcesStatement(pastedStatement) : null;
  const showWebSourceBadge = !usingPasted && structuredStatement?.source === "sarvam_web";

  const hasContent = usingPasted || Boolean(structuredStatement);
  const displayTimeLimit = usingPasted
    ? parsedPasted?.timeLimit || "—"
    : structuredStatement?.timeLimit || "—";
  const displayMemoryLimit = usingPasted
    ? parsedPasted?.memoryLimit || "—"
    : structuredStatement?.memoryLimit || "—";
  const displayInputMode = usingPasted
    ? parsedPasted?.inputType || "standard input"
    : structuredStatement?.inputMode || "standard input";
  const displayOutputMode = usingPasted
    ? parsedPasted?.outputType || "standard output"
    : "standard output";

  const displayBody = usingPasted
    ? parsedPasted?.body.join("\n\n") || ""
    : structuredStatement?.description || "";
  const displayInput = usingPasted
    ? parsedPasted?.inputSection.join("\n\n") || ""
    : structuredStatement?.inputFormat || "";
  const displayOutput = usingPasted
    ? parsedPasted?.outputSection.join("\n\n") || ""
    : structuredStatement?.outputFormat || "";
  const displayExamples: ParsedCfExample[] = usingPasted
    ? parsedPasted?.examples || []
    : structuredStatement?.examples || [];
  const displayNote = usingPasted
    ? parsedPasted?.noteSection.join("\n\n") || ""
    : structuredStatement?.note || "";

  const copyBlock = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(null), 1400);
    } catch {
      return;
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 overflow-x-auto overflow-y-hidden border-b border-[var(--border)] bg-[var(--surface-subtle)] px-4 whitespace-nowrap">
        <div className="flex shrink-0 items-center gap-2 text-[11px]">
          <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono font-medium text-[var(--text)]">
            {contestId}
            {problemIndex}
          </span>
          <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[var(--text-muted)]">
            {rating}
          </span>
          {tagsVisible && tags.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowTags((v) => !v)}
              className="font-mono text-[var(--accent)] hover:underline"
            >
              {showTags ? "Hide tags" : `Show tags (${tags.length})`}
            </button>
          ) : (
            <span className="font-mono text-[var(--text-soft)]">{hiddenTagsLabel}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface)]">
            <button
              type="button"
              onClick={() => onFontSizeChange(Math.max(12, fontSize - 1))}
              aria-label="Decrease statement font size"
              title="Smaller text"
              className="px-2 py-1 font-mono text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              A-
            </button>
            <span
              className="border-x border-[var(--border)] px-1.5 py-1 font-mono text-[10px] text-[var(--text-muted)]"
              title="Statement font size in pixels"
            >
              {fontSize}px
            </span>
            <button
              type="button"
              onClick={() => onFontSizeChange(Math.min(20, fontSize + 1))}
              aria-label="Increase statement font size"
              title="Larger text"
              className="px-2 py-1 font-mono text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]"
            >
              A+
            </button>
          </div>

          {onScanClick && (
            <button
              type="button"
              disabled={scanning}
              onClick={onScanClick}
              title="Scan a screenshot or PDF of this problem using Sarvam Vision"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--accent)] hover:border-[var(--accent)]/60 disabled:opacity-50"
            >
              {scanning ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <ScanText className="h-3 w-3" />
              )}
              {scanning ? "Scanning…" : "Scan"}
            </button>
          )}

          <button
            type="button"
            onClick={onEditClick}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
          >
            <FileEdit className="h-3 w-3" />
            {hasContent ? "Edit" : "Paste"}
          </button>

          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-medium text-[var(--text)] hover:border-[var(--border-strong)]"
          >
            CF <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6 sm:px-9">
        <div
          className="mx-auto max-w-[760px] font-serif text-[var(--text)]"
          style={{ fontSize: `${fontSize}px`, lineHeight: 1.65 }}
        >
          <div className="mb-6 text-center">
            <h1 className="text-[1.48em] font-semibold tracking-tight">
              {problemIndex}. {problemName}
            </h1>
            <div className="mt-2 space-y-0.5 text-[0.8em] text-[var(--text-muted)]">
              <p>
                <span className="font-semibold text-[var(--text)]">time limit per test</span>{" "}
                {displayTimeLimit}
              </p>
              <p>
                <span className="font-semibold text-[var(--text)]">memory limit per test</span>{" "}
                {displayMemoryLimit}
              </p>
              <p>
                <span className="font-semibold text-[var(--text)]">input</span> {displayInputMode}
              </p>
              <p>
                <span className="font-semibold text-[var(--text)]">output</span> {displayOutputMode}
              </p>
            </div>
            {tagsVisible && showTags && tags.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-1.5 font-sans">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {!hasContent ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] p-6 text-center font-sans text-sm">
              <p className="font-medium text-[var(--text)]">Statement isn&apos;t cached yet.</p>
              <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[var(--text-muted)]">
                Open {contestId}
                {problemIndex} on Codeforces and paste the statement once—it formats into Codeforces style and extracts sample tests automatically.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="ed-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium"
                >
                  Open on Codeforces <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  onClick={onEditClick}
                  className="ed-btn-accent inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium"
                >
                  <FileEdit className="h-3.5 w-3.5" />
                  Paste statement
                </button>
                {onScanClick && (
                  <button
                    type="button"
                    disabled={scanning}
                    onClick={onScanClick}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--accent)] disabled:opacity-50"
                  >
                    {scanning ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ScanText className="h-3.5 w-3.5" />
                    )}
                    {scanning ? "Scanning…" : "Scan screenshot / PDF"}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {displayBody && <CfRichBlock text={displayBody} blockKey="body" />}

              {displayInput && (
                <section>
                  <h2 className="mb-2 text-[1.08em] font-semibold">Input</h2>
                  <CfRichBlock text={displayInput} blockKey="input" />
                </section>
              )}

              {displayOutput && (
                <section>
                  <h2 className="mb-2 text-[1.08em] font-semibold">Output</h2>
                  <CfRichBlock text={displayOutput} blockKey="output" />
                </section>
              )}

              {displayExamples.length > 0 && (
                <section>
                  <h2 className="mb-2.5 text-[1.08em] font-semibold">
                    {displayExamples.length === 1 ? "Example" : "Examples"}
                  </h2>
                  <div className="space-y-4 font-sans">
                    {displayExamples.map((ex, idx) => (
                      <div
                        key={idx}
                        className="overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--surface-subtle)]"
                      >
                        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs">
                          <span className="font-semibold text-[var(--text)]">input</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={running}
                              onClick={() => onRunExample(ex)}
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline disabled:opacity-50"
                            >
                              <Play className="h-3 w-3" /> Run sample
                            </button>
                            <button
                              type="button"
                              onClick={() => void copyBlock(`in-${idx}`, ex.input)}
                              aria-label={`Copy sample ${idx + 1} input`}
                              className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]"
                            >
                              {copiedKey === `in-${idx}` ? (
                                <Check className="h-3 w-3 text-[var(--success)]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              {copiedKey === `in-${idx}` ? "Copied" : "Copy"}
                            </button>
                          </div>
                        </div>
                        <pre className="overflow-x-auto px-3 py-2 font-mono text-[13px] leading-snug text-[var(--text)]">
                          {ex.input || "(empty)"}
                        </pre>

                        <div className="flex items-center justify-between border-y border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs">
                          <span className="font-semibold text-[var(--text)]">output</span>
                          <button
                            type="button"
                            onClick={() => void copyBlock(`out-${idx}`, ex.output)}
                            aria-label={`Copy sample ${idx + 1} output`}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text)]"
                          >
                            {copiedKey === `out-${idx}` ? (
                              <Check className="h-3 w-3 text-[var(--success)]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedKey === `out-${idx}` ? "Copied" : "Copy"}
                          </button>
                        </div>
                        <pre className="overflow-x-auto px-3 py-2 font-mono text-[13px] leading-snug text-[var(--text)]">
                          {ex.output}
                        </pre>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {displayNote && (
                <section>
                  <h2 className="mb-2 text-[1.08em] font-semibold">Note</h2>
                  <div className="text-[0.94em]">
                    <CfRichBlock text={displayNote} blockKey="note" />
                  </div>
                </section>
              )}
            </div>
          )}

          {(editorialStatus !== "idle" || showWebSourceBadge) && (
            <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 font-sans text-[11px] text-[var(--text-muted)]">
              {editorialStatus !== "idle" && (
                <span>
                  {editorialStatus === "ready"
                    ? editorialSource === "web_search"
                      ? "Tutor notes ready (grounded via web editorial)"
                      : editorialSource === "dataset"
                        ? "Tutor notes ready (grounded in official editorial)"
                        : editorialHasStatement
                          ? "Tutor notes ready"
                          : "Draft tutor notes ready"
                    : editorialStatus === "preparing"
                      ? "Preparing tutor notes in background…"
                      : "Tutor notes unavailable"}
                </span>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {showWebSourceBadge && (
                  <span className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                    {editorialStatus !== "idle" ? "Fetched via Sarvam Web" : "Fetched via Web"}
                  </span>
                )}
                {editorialStatus === "error" && (
                  <button
                    type="button"
                    onClick={onRetryNotes}
                    className="font-medium text-[var(--accent)] hover:underline"
                  >
                    Retry
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
