import { getJudge0ApiKey, getJudge0ApiUrl } from "./env";
import { runCodeWithJudge0 } from "./judge0";

export interface CppRunResult {
  stdout: string;
  stderr: string;
  compileOutput: string;
  statusId: number;
  statusDescription: string;
  time: string | null;
  memory: number | null;
  engine: string;
  ok: boolean;
}

const ANSI_RE = /\u001b\[[0-9;]*[A-Za-z]/g;

function stripAnsi(text: string): string {
  return text.replace(ANSI_RE, "");
}

function linesToText(lines?: Array<{ text?: string }>): string {
  if (!Array.isArray(lines)) return "";
  return lines.map((l) => l.text ?? "").join("\n");
}

function shouldTryJudge0(): boolean {
  const url = getJudge0ApiUrl();
  const key = getJudge0ApiKey();
  return Boolean(key) || !url.includes("ce.judge0.com");
}

async function runWithGodbolt(sourceCode: string, stdin: string): Promise<CppRunResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch("https://godbolt.org/api/compiler/g141/compile", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        source: sourceCode,
        options: {
          userArguments: "-O2 -std=c++20",
          executeParameters: {
            args: [],
            stdin,
          },
          compilerOptions: {
            executorRequest: true,
          },
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Godbolt returned ${res.status}`);
    }

    const data = (await res.json()) as {
      code?: number | null;
      timedOut?: boolean;
      didExecute?: boolean;
      stdout?: Array<{ text?: string }>;
      stderr?: Array<{ text?: string }>;
      execTime?: number;
      buildResult?: {
        code?: number;
        timedOut?: boolean;
        stderr?: Array<{ text?: string }>;
      };
    };

    const buildCode = data.buildResult?.code ?? 0;
    const compileStderr = stripAnsi(linesToText(data.buildResult?.stderr));

    if (data.buildResult?.timedOut) {
      return {
        stdout: "",
        stderr: "",
        compileOutput: "Compilation timed out.",
        statusId: 6,
        statusDescription: "Compilation Timeout",
        time: null,
        memory: null,
        engine: "GCC 14.1",
        ok: false,
      };
    }

    if (buildCode !== 0 || data.didExecute === false) {
      return {
        stdout: "",
        stderr: "",
        compileOutput: compileStderr || "Compilation failed.",
        statusId: 6,
        statusDescription: "Compilation Error",
        time: null,
        memory: null,
        engine: "GCC 14.1",
        ok: false,
      };
    }

    if (data.timedOut) {
      return {
        stdout: linesToText(data.stdout),
        stderr: stripAnsi(linesToText(data.stderr)),
        compileOutput: compileStderr,
        statusId: 5,
        statusDescription: "Time Limit Exceeded",
        time: data.execTime != null ? (data.execTime / 1000).toFixed(3) : null,
        memory: null,
        engine: "GCC 14.1",
        ok: false,
      };
    }

    const ok = data.code === 0;
    const codeLabel = typeof data.code === "number" ? `exit ${data.code}` : "unknown exit";
    return {
      stdout: linesToText(data.stdout),
      stderr: stripAnsi(linesToText(data.stderr)),
      compileOutput: compileStderr,
      statusId: ok ? 3 : 11,
      statusDescription: ok ? "Accepted" : `Runtime Error (${codeLabel})`,
      time: data.execTime != null ? (data.execTime / 1000).toFixed(3) : null,
      memory: null,
      engine: "GCC 14.1",
      ok,
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runWithWandbox(sourceCode: string, stdin: string): Promise<CppRunResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch("https://wandbox.org/api/compile.json", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        compiler: "gcc-head",
        code: sourceCode,
        stdin,
        "compiler-option-raw": "-O2\n-std=c++20",
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Wandbox returned ${res.status}`);
    }

    const data = (await res.json()) as {
      status?: string;
      signal?: string;
      compiler_error?: string;
      compiler_output?: string;
      program_output?: string;
      program_error?: string;
    };

    const compileErr = stripAnsi(data.compiler_error ?? "").trim();
    const compileOut = stripAnsi(`${data.compiler_error ?? ""}${data.compiler_output ?? ""}`).trim();
    const hasExecutionResult =
      data.signal !== undefined ||
      data.program_output !== undefined ||
      data.program_error !== undefined;

    if (data.status === undefined || (compileErr && !hasExecutionResult)) {
      return {
        stdout: "",
        stderr: "",
        compileOutput: compileOut || "Compilation failed.",
        statusId: 6,
        statusDescription: "Compilation Error",
        time: null,
        memory: null,
        engine: "GCC",
        ok: false,
      };
    }

    const ok = data.status === "0" && !data.signal;
    return {
      stdout: data.program_output ?? "",
      stderr: stripAnsi(data.program_error ?? ""),
      compileOutput: compileOut,
      statusId: ok ? 3 : data.signal ? 5 : 11,
      statusDescription: ok
        ? "Accepted"
        : data.signal
          ? `Terminated (${data.signal})`
          : `Runtime Error (exit ${data.status})`,
      time: null,
      memory: null,
      engine: "GCC",
      ok,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function runCpp(sourceCode: string, stdin: string): Promise<CppRunResult> {
  if (shouldTryJudge0()) {
    try {
      const res = await runCodeWithJudge0({
        language: "cpp",
        sourceCode,
        stdin,
      });
      return { ...res, engine: "Judge0" };
    } catch (err) {
      console.error("Judge0 runner fallback:", err instanceof Error ? err.message : err);
    }
  }

  try {
    return await runWithGodbolt(sourceCode, stdin);
  } catch (err) {
    console.error("Godbolt runner fallback:", err instanceof Error ? err.message : err);
  }

  return runWithWandbox(sourceCode, stdin);
}

export function normalizeOutput(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

export function extractSampleTests(
  statement: string
): Array<{ id: string; input: string; expected: string }> {
  const normalized = statement.replace(/\r\n/g, "\n");
  const exMatch = /(?:^|\n)[ \t]*Examples?[ \t]*(?:\n|$)/i.exec(normalized);
  if (!exMatch || exMatch.index === undefined) {
    return [];
  }
  const afterEx = normalized.slice(exMatch.index + exMatch[0].length);
  const noteMatch = /(?:^|\n)[ \t]*Notes?[ \t]*(?:\n|$)/i.exec(afterEx);
  const section = noteMatch && noteMatch.index !== undefined ? afterEx.slice(0, noteMatch.index) : afterEx;

  const blocks: Array<{ id: string; input: string; expected: string }> = [];
  const pattern =
    /(?:^|\n)[ \t]*Input(?:[ \t]*\n?[ \t]*Copy|[ \t]*\(Copy\))?[ \t]*\n([\s\S]*?)Output(?:[ \t]*\n?[ \t]*Copy|[ \t]*\(Copy\))?[ \t]*\n([\s\S]*?)(?=\n[ \t]*Input(?:[ \t]*\n?[ \t]*Copy|[ \t]*\(Copy\))?[ \t]*\n|$)/gi;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(section)) !== null && blocks.length < 10) {
    const input = match[1].trim();
    const expected = match[2].trim();
    if (input || expected) {
      blocks.push({
        id: `sample-${blocks.length + 1}-${Date.now()}`,
        input,
        expected,
      });
    }
  }

  return blocks;
}
