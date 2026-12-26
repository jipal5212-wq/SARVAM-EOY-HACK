import {
  sarvamChat,
  type EditorialBrief,
} from "./sarvam";
import type { ChatLang } from "./types";

export type VoiceToolName =
  | "analyze_solution_cpp"
  | "show_solution_cpp"
  | "get_latest_test_run";

export interface VoiceToolInput {
  tool: VoiceToolName;
  problemName: string;
  problemRating: number;
  pastedStatement: string;
  currentCode: string;
  chatLang: ChatLang;
  solved: boolean;
  editorial: EditorialBrief | null;
  runSummary?: string;
  visionNotes?: string;
}

export interface VoiceToolResult {
  tool: VoiceToolName;
  label: string;
  spokenText: string;
  chatMarkdown: string;
}

const MAX_CHAT_CODE_CHARS = 8000;
const MAX_ANALYZE_CODE_CHARS = 24000;

export function getVoiceToolLabel(tool: VoiceToolName): string {
  if (tool === "analyze_solution_cpp") return "Analyzing solution.cpp…";
  if (tool === "show_solution_cpp") return "Sending solution.cpp…";
  return "Checking latest test run…";
}

export function detectVoiceTool(transcript: string): VoiceToolName | null {
  const norm = transcript
    .toLowerCase()
    .replace(/[^\p{L}\p{N}.\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm) return null;

  const mentionsCode =
    /\b(solution\.?cpp|my code|current code|this code|the code|mera code|code|solution)\b/.test(
      norm
    );
  const asksAnalyze =
    /\b(analyz\w*|analys\w*|read|review|inspect|audit|check|scan|debug|examine|padh\w*|dekho|samjhao|batao)\b/.test(
      norm
    );
  const asksSendOnly =
    /\b(send|paste|drop|show|share|post|put|bhej\w*|daal\w*|dal\w*)\b/.test(norm);

  if (asksAnalyze && mentionsCode) {
    return "analyze_solution_cpp";
  }

  if (asksSendOnly && /\b(solution\.?cpp|my code|current code|mera code|code)\b/.test(norm)) {
    return "show_solution_cpp";
  }

  if (
    /\b(what failed|why did it fail|test summary|run summary|compiler error|compile error|last output|latest run|last run|test run)\b/.test(
      norm
    ) ||
    ((asksSendOnly || asksAnalyze) && /\b(test|output|verdict|error|run)\b/.test(norm))
  ) {
    return "get_latest_test_run";
  }

  return null;
}

function formatCodeForChat(code: string): { display: string; lineCount: number; truncated: boolean } {
  const cleaned = code.replace(/\r\n/g, "\n").trimEnd();
  const lineCount = cleaned ? cleaned.split("\n").length : 0;
  if (cleaned.length <= MAX_CHAT_CODE_CHARS) {
    return { display: cleaned, lineCount, truncated: false };
  }
  return {
    display: `${cleaned.slice(0, MAX_CHAT_CODE_CHARS)}\n...`,
    lineCount,
    truncated: true,
  };
}

function formatNumbered(code: string): string {
  return code
    .slice(0, MAX_ANALYZE_CODE_CHARS)
    .split(/\r?\n/)
    .slice(0, 600)
    .map((line, idx) => `${idx + 1}: ${line}`)
    .join("\n");
}

function safeJson(raw: string): Record<string, unknown> | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function langInstruction(lang: ChatLang): string {
  if (lang === "hindi") {
    return "Write all fields in natural, respectful Hindi (Devanagari, 'आप' register) keeping C++ identifiers and CS terms in English. No 'भाई'/'यार' or forced slang.";
  }
  if (lang === "hinglish") {
    return "Write all fields in natural, respectful Hinglish ('aap' register). Avoid 'bhai', 'bhaiya', 'yaar', 'bro', 'arre', 'tera', 'dost', 'no cap', 'fr fr', 'bestie'.";
  }
  return "Write all fields in crisp, natural English with a light, dry Gen Z wit in spoken (never cringe). Avoid 'bhai', 'bhaiya', 'yaar', 'bro', 'arre', 'dude', 'bestie', 'no cap', 'fr fr', 'bussin', 'rizz', and 'slay'.";
}

function emptyCodeMessage(lang: ChatLang): string {
  if (lang === "hindi") {
    return "आपका solution.cpp अभी खाली है। पहले कुछ कोड लिखिए, फिर मैं उसे पढ़कर chat में भेज दूँगी।";
  }
  if (lang === "hinglish") {
    return "Aapka solution.cpp abhi empty hai. Pehle thoda code likhiye, phir main analyze karke chat mein bhej dungi.";
  }
  return "Your solution.cpp is currently blank — hard to roast zero lines of code. Write a draft and ask me again.";
}

export async function executeVoiceTool(input: VoiceToolInput): Promise<VoiceToolResult> {
  const label = getVoiceToolLabel(input.tool);
  const trimmedCode = input.currentCode.trim();

  if (input.tool === "get_latest_test_run") {
    const run = input.runSummary?.trim();
    if (!run) {
      const msg =
        input.chatLang === "hindi"
          ? "अभी तक कोई test run नहीं हुआ है। पहले Run दबाइए, फिर परिणाम पूछिए।"
          : input.chatLang === "hinglish"
            ? "Abhi tak koi test run nahi hua hai. Pehle Run press kijiye, phir result check kar lungi."
            : "No test run on record yet. Hit Run first so I actually have something to inspect.";
      return {
        tool: input.tool,
        label,
        spokenText: msg,
        chatMarkdown: `**Tool:** \`get_latest_test_run\`\n\n${msg}`,
      };
    }
    const firstLine = run.split(/\r?\n/)[0].slice(0, 180);
    const spoken =
      input.chatLang === "hindi"
        ? `मैंने आपका पिछला test run chat में भेज दिया है: ${firstLine}`
        : input.chatLang === "hinglish"
          ? `Maine aapka latest test run chat mein daal diya hai: ${firstLine}`
          : `Sent your latest test run to chat. Headline: ${firstLine}`;
    return {
      tool: input.tool,
      label,
      spokenText: spoken.slice(0, 260),
      chatMarkdown: `**Tool:** \`get_latest_test_run\`\n\n\`\`\`text\n${run.slice(0, 3500)}\n\`\`\``,
    };
  }

  if (!trimmedCode) {
    const msg = emptyCodeMessage(input.chatLang);
    return {
      tool: input.tool,
      label,
      spokenText: msg,
      chatMarkdown: `**Tool:** \`${input.tool}\` · \`solution.cpp\`\n\n${msg}`,
    };
  }

  const { display, lineCount, truncated } = formatCodeForChat(input.currentCode);
  const codeBlockHeader = truncated
    ? `\`solution.cpp\` (${lineCount} lines, preview truncated; full code analyzed)`
    : `\`solution.cpp\` (${lineCount} ${lineCount === 1 ? "line" : "lines"})`;

  if (input.tool === "show_solution_cpp") {
    const spoken =
      input.chatLang === "hindi"
        ? `मैंने आपका ${lineCount} लाइन का solution.cpp chat में भेज दिया है।`
        : input.chatLang === "hinglish"
          ? `Aapka ${lineCount}-line solution.cpp chat mein bhej diya hai.`
          : `Dropped your ${lineCount}-line solution.cpp into chat. Say analyze my code whenever you want the honest review.`;
    return {
      tool: input.tool,
      label,
      spokenText: spoken,
      chatMarkdown: `**Tool:** \`show_solution_cpp\` · ${codeBlockHeader}\n\n\`\`\`cpp\n${display}\n\`\`\``,
    };
  }

  const spoilerRule = input.solved
    ? "The user has unlocked the full solution. Be direct about algorithmic mistakes, edge cases, complexity, and concrete fixes (no need to paste a giant replacement file)."
    : "STRICT SPOILER RULE: Do NOT reveal the full optimal algorithm, complete editorial walkthrough, or full working solution code yet. Focus strictly on bugs, edge cases, complexity issues, and subtle next steps visible in their code.";

  const systemPrompt = [
    "You are Codi, a sharp competitive programming mentor inside F*cp running the `analyze_solution_cpp` tool.",
    "Carefully inspect the numbered C++20 code (and any test run / Vision notes). Cite exact line numbers and variable names. Never invent bugs that do not exist.",
    spoilerRule,
    langInstruction(input.chatLang),
    "Return ONLY valid JSON with these exact keys:",
    "{",
    '  "spoken": "1 to 2 punchy spoken sentences under 240 chars summarizing the top finding with light dry wit; NO markdown, NO backticks, NO LaTeX, NO dollar signs, NO emojis",',
    '  "summary": "1 crisp sentence overall verdict",',
    '  "findings": ["bullet 1 citing line/var", "bullet 2", "bullet 3 (max 5)"],',
    '  "complexity": "expected time and space of their current code using inline LaTeX like $O(n^2)$ time, $O(n)$ space",',
    '  "nextStep": "1 concrete next step to try right now"',
    "}",
  ].join("\n");

  const editorialBlock = input.editorial
    ? [
        `Summary: ${input.editorial.summary}`,
        `Pitfalls: ${input.editorial.pitfalls.join("; ")}`,
        input.solved ? `Algorithm: ${input.editorial.algorithm}` : "",
      ]
        .filter(Boolean)
        .join("\n")
    : "";

  const userParts = [
    `Problem: ${input.problemName} (rating ${input.problemRating})`,
    input.pastedStatement ? `<statement>\n${input.pastedStatement.slice(0, 2600)}\n</statement>` : "",
    editorialBlock ? `<internal_editorial>\n${editorialBlock}\n</internal_editorial>` : "",
    input.runSummary?.trim() ? `<latest_test_run>\n${input.runSummary.trim().slice(0, 1600)}\n</latest_test_run>` : "",
    input.visionNotes?.trim() ? `<vision_scanned_notes>\n${input.visionNotes.trim().slice(0, 1200)}\n</vision_scanned_notes>` : "",
    `<solution_cpp_numbered>\n${formatNumbered(input.currentCode)}\n</solution_cpp_numbered>`,
  ].filter(Boolean);

  const raw = await sarvamChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userParts.join("\n\n") },
    ],
    {
      model: "sarvam-105b-conversations",
      temperature: 0.3,
      maxTokens: 600,
      timeoutMs: 18000,
    }
  );

  const parsed = safeJson(raw);
  const spokenRaw =
    typeof parsed?.spoken === "string" && parsed.spoken.trim()
      ? parsed.spoken.trim()
      : `Sent your ${lineCount}-line solution.cpp to chat with my analysis. Check the highlighted findings there.`;
  const summary =
    typeof parsed?.summary === "string" && parsed.summary.trim()
      ? parsed.summary.trim()
      : raw.trim().slice(0, 400) || "Reviewed your current solution.cpp.";
  const findings = Array.isArray(parsed?.findings)
    ? parsed.findings
        .map((item) => String(item).trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];
  const complexity =
    typeof parsed?.complexity === "string" && parsed.complexity.trim()
      ? parsed.complexity.trim()
      : "";
  const nextStep =
    typeof parsed?.nextStep === "string" && parsed.nextStep.trim()
      ? parsed.nextStep.trim()
      : "";

  const analysisParts: string[] = [`**Analysis**\n${summary}`];
  if (findings.length > 0) {
    analysisParts.push(`**Findings**\n${findings.map((f) => `- ${f}`).join("\n")}`);
  }
  if (complexity) {
    analysisParts.push(`**Complexity:** ${complexity}`);
  }
  if (nextStep) {
    analysisParts.push(`**Next step:** ${nextStep}`);
  }

  const chatMarkdown = [
    `**Tool:** \`analyze_solution_cpp\` · ${codeBlockHeader}`,
    `\`\`\`cpp\n${display}\n\`\`\``,
    analysisParts.join("\n\n"),
  ].join("\n\n");

  return {
    tool: input.tool,
    label,
    spokenText: spokenRaw.slice(0, 260),
    chatMarkdown: chatMarkdown.slice(0, 11800),
  };
}
