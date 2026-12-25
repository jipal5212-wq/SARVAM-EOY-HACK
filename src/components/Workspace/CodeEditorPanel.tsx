"use client";

import { useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import {
  Check,
  Code2,
  Cpu,
  HardDrive,
  Loader2,
  Play,
  RotateCcw,
  Terminal,
} from "lucide-react";
import type { Language } from "@/lib/types";
import { useTheme } from "@/components/ThemeContext";
import {
  LANGUAGE_LABELS,
  MONACO_LANGUAGE_MAP,
  STARTER_TEMPLATES,
} from "./workspaceUtils";

interface RunOutput {
  stdout: string;
  stderr: string;
  compileOutput: string;
  status: string;
  time: string | null;
  memory: number | null;
}

interface CodeEditorPanelProps {
  questId: string;
  language: Language;
  code: string;
  sampleInput: string;
  isLight?: boolean;
  onLanguageChange: (lang: Language) => void;
  onCodeChange: (code: string) => void;
}

const LANGUAGES: Language[] = ["cpp", "python", "java"];

export default function CodeEditorPanel({
  questId,
  language,
  code,
  sampleInput,
  isLight: isLightProp,
  onLanguageChange,
  onCodeChange,
}: CodeEditorPanelProps) {
  const themeCtx = useTheme();
  const isLight = isLightProp ?? themeCtx.isLight;

  const [stdin, setStdin] = useState(sampleInput);
  const [useCustomStdin, setUseCustomStdin] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [output, setOutput] = useState<RunOutput | null>(null);
  const [consoleTab, setConsoleTab] = useState<"output" | "stdin">("output");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedKeyRef = useRef<string>(`${language}:${code}`);

  useEffect(() => {
    if (!useCustomStdin) {
      setStdin(sampleInput);
    }
  }, [sampleInput, useCustomStdin]);

  useEffect(() => {
    const key = `${language}:${code}`;
    if (key === lastSavedKeyRef.current) return;

    setSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    saveTimerRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/quest/${questId}/draft`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language, code }),
        });
        if (!res.ok) throw new Error("Draft save failed");
        lastSavedKeyRef.current = key;
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    }, 650);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [questId, language, code]);

  async function handleRun() {
    setRunning(true);
    setRunError(null);
    setConsoleTab("output");
    try {
      const effectiveStdin = useCustomStdin ? stdin : sampleInput;
      const res = await fetch("/api/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questId,
          language,
          code,
          stdin: effectiveStdin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        setRunError(data.error ?? "Rate limit reached — wait a few seconds and try again.");
        return;
      }
      if (!res.ok) {
        setRunError(data.error ?? "Judge0 execution failed.");
        return;
      }
      setOutput({
        stdout: data.stdout ?? "",
        stderr: data.stderr ?? "",
        compileOutput: data.compileOutput ?? "",
        status: data.status ?? data.statusDescription ?? "Completed",
        time: data.time ?? null,
        memory: typeof data.memory === "number" ? data.memory : null,
      });
    } catch {
      setRunError("Network error while running code.");
    } finally {
      setRunning(false);
    }
  }

  function handleResetTemplate() {
    onCodeChange(STARTER_TEMPLATES[language]);
  }

  const statusTone = output
    ? output.status.toLowerCase().includes("accept")
      ? "text-[var(--success)] border-[var(--success)] bg-[var(--success-soft)]"
      : output.status.toLowerCase().includes("error") || output.status.toLowerCase().includes("exceeded")
      ? "text-[var(--danger)] border-[var(--danger)] bg-[var(--danger-soft)]"
      : "text-[var(--warn)] border-[var(--warn)] bg-[var(--warn-soft)]"
    : "";

  return (
    <div className="ed-card flex h-full min-h-[540px] flex-col overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2">
        <div className="flex items-center gap-1">
          <Code2 className="mr-1.5 h-4 w-4 text-[var(--accent)]" />
          {LANGUAGES.map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => onLanguageChange(lang)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                language === lang
                  ? "ed-btn-primary"
                  : "text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
              }`}
            >
              {LANGUAGE_LABELS[lang]}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-muted)]">
            {saveState === "saving" && (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />
                Saving
              </>
            )}
            {saveState === "saved" && (
              <>
                <Check className="h-3 w-3 text-[var(--success)]" />
                Saved
              </>
            )}
            {saveState === "error" && <span className="text-[var(--danger)]">Unsaved</span>}
          </span>

          <button
            type="button"
            onClick={handleResetTemplate}
            title="Reset starter template"
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[var(--text-muted)] transition hover:border-[var(--border-strong)] hover:text-[var(--text)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleRun}
            disabled={running}
            className="ed-btn-accent inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-60"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            {running ? "Running..." : "Run"}
          </button>
        </div>
      </div>

      <div
        className={`min-h-[300px] flex-1 ${isLight ? "bg-white" : "bg-[#1e1e1e]"}`}
      >
        <Editor
          height="100%"
          language={MONACO_LANGUAGE_MAP[language]}
          theme={isLight ? "vs" : "vs-dark"}
          value={code}
          onChange={(val) => onCodeChange(val ?? "")}
          options={{
            minimap: { enabled: false },
            fontSize: 13,
            fontFamily: "var(--font-jetbrains-mono), ui-monospace, monospace",
            automaticLayout: true,
            scrollBeyondLastLine: false,
            tabSize: 4,
            wordWrap: "on",
            padding: { top: 12, bottom: 12 },
            smoothScrolling: true,
          }}
          loading={
            <div className="flex h-full items-center justify-center gap-2 bg-[var(--surface)] text-xs text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
              Loading editor...
            </div>
          }
        />
      </div>

      <div className="border-t border-[var(--border)] bg-[var(--surface-subtle)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] px-3 py-1.5">
          <div className="flex items-center gap-1.5">
            <Terminal className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <button
              type="button"
              onClick={() => setConsoleTab("output")}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                consoleTab === "output"
                  ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              Output
            </button>
            <button
              type="button"
              onClick={() => setConsoleTab("stdin")}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                consoleTab === "stdin"
                  ? "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {useCustomStdin ? "Custom Input *" : "Sample Input"}
            </button>
          </div>

          {output && consoleTab === "output" && (
            <div className="flex items-center gap-2">
              <span className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${statusTone}`}>
                {output.status}
              </span>
              {output.time !== null && (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--text-muted)]">
                  <Cpu className="h-3 w-3" />
                  {output.time}s
                </span>
              )}
              {output.memory !== null && (
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[var(--text-muted)]">
                  <HardDrive className="h-3 w-3" />
                  {output.memory} KB
                </span>
              )}
            </div>
          )}
        </div>

        <div className="h-44 overflow-auto p-3 font-mono text-xs">
          {consoleTab === "stdin" ? (
            <div className="flex h-full flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={useCustomStdin}
                    onChange={(e) => setUseCustomStdin(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  Use custom stdin instead of problem sample
                </label>
                {useCustomStdin && (
                  <button
                    type="button"
                    onClick={() => {
                      setUseCustomStdin(false);
                      setStdin(sampleInput);
                    }}
                    className="text-[var(--accent)] hover:underline"
                  >
                    Reset to sample
                  </button>
                )}
              </div>
              <textarea
                value={useCustomStdin ? stdin : sampleInput}
                onChange={(e) => {
                  setUseCustomStdin(true);
                  setStdin(e.target.value);
                }}
                placeholder="Paste input for Judge0 Run..."
                className="flex-1 resize-none rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 font-mono text-xs text-[var(--text)] placeholder:text-[var(--text-soft)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          ) : runError ? (
            <div className="rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-2.5 text-[var(--danger)]">
              {runError}
            </div>
          ) : running ? (
            <div className="flex h-full items-center justify-center gap-2 text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" />
              Running on Judge0...
            </div>
          ) : !output ? (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-center text-[var(--text-muted)]">
              <span>Hit Run to execute your code via Judge0.</span>
              <span className="text-[11px] text-[var(--text-soft)]">
                Submit your final solution on Codeforces, then click Check Verdict.
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {output.compileOutput && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--warn)]">
                    Compile Output
                  </div>
                  <pre className="whitespace-pre-wrap rounded-lg border border-[var(--warn)] bg-[var(--warn-soft)] p-2 text-[var(--text)]">
                    {output.compileOutput}
                  </pre>
                </div>
              )}
              {output.stderr && (
                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--danger)]">
                    Stderr
                  </div>
                  <pre className="whitespace-pre-wrap rounded-lg border border-[var(--danger)] bg-[var(--danger-soft)] p-2 text-[var(--text)]">
                    {output.stderr}
                  </pre>
                </div>
              )}
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--success)]">
                  Stdout
                </div>
                <pre className="whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text)]">
                  {output.stdout || "(no stdout)"}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
