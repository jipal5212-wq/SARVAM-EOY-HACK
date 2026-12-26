import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { sarvamChat } from "@/lib/sarvam";
import { soloEditorialBriefSchema } from "@/lib/solo-context";

const schema = z.object({
  problemKey: z.string().min(2).max(20),
  problemName: z.string().min(1).max(240),
  problemRating: z.number().int().min(0).max(5000).default(800),
  tags: z.array(z.string().max(60)).max(20).default([]),
  pastedStatement: z.string().max(6000).default(""),
  currentCode: z.string().min(15).max(40000),
  runSummary: z.string().max(3000).optional(),
  visionNotes: z.string().max(3000).optional(),
  editorial: soloEditorialBriefSchema.nullable().optional(),
  allowLogicHints: z.boolean().default(false),
  chatLang: z.enum(["hinglish", "hindi", "english"]).default("english"),
});

export interface LiveCodeReviewResult {
  status: "ok" | "bug" | "edge_case" | "hint";
  headline: string;
  detail: string;
  lineHint: string | null;
}

function numberedCode(code: string): string {
  return code
    .slice(0, 24000)
    .split(/\r?\n/)
    .slice(0, 600)
    .map((line, idx) => `${idx + 1}: ${line}`)
    .join("\n");
}

function parseReviewJson(raw: string): LiveCodeReviewResult {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(raw.slice(start, end + 1)) as Partial<LiveCodeReviewResult>;
      const status =
        parsed.status === "bug" ||
        parsed.status === "edge_case" ||
        parsed.status === "hint" ||
        parsed.status === "ok"
          ? parsed.status
          : "hint";
      const headline = String(parsed.headline ?? "").trim().slice(0, 140);
      const detail = String(parsed.detail ?? "").trim().slice(0, 360);
      const lineHint =
        typeof parsed.lineHint === "string" && parsed.lineHint.trim()
          ? parsed.lineHint.trim().slice(0, 40)
          : null;
      if (headline && detail) {
        return { status, headline, detail, lineHint };
      }
    } catch {
      return {
        status: "hint",
        headline: "Quick code check",
        detail: raw.trim().slice(0, 260),
        lineHint: null,
      };
    }
  }
  return {
    status: "hint",
    headline: "Quick code check",
    detail: raw.trim().slice(0, 260) || "Keep going — run a sample test to verify output.",
    lineHint: null,
  };
}

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const rl = checkDualRateLimit("code_review", `guest:${guestId}`, getClientIp(req), 18, 60_000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Code watch cooling down.", resetAt: rl.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid review request." }, { status: 400 });
  }

  const d = parsed.data;
  const langRule =
    d.chatLang === "hindi"
      ? "Write headline and detail in polite, professional Hindi (Devanagari) with C++ identifiers in English. No slang."
      : d.chatLang === "english"
        ? "Write headline and detail in crisp, professional English. Never use casual slang like 'bhai', 'bhaiya', 'yaar', or 'bro'."
        : "Write headline and detail in polite, professional Hinglish (respectful 'aap' register). Never use slang like 'bhai', 'bhaiya', 'yaar', or 'tera'.";

  const spoilerRule = d.allowLogicHints
    ? "You may flag both C++ implementation bugs AND algorithmic/edge-case flaws relative to the editorial, without dumping full code."
    : "STRICT SPOILER RULE: Only flag C++ bugs, syntax errors, integer overflow, out-of-bounds access, uninitialized variables, I/O mistakes, or runtime crashes visible in their code/test output. Do NOT reveal the problem's intended algorithm or solution trick yet.";

  const systemPrompt = [
    "You are a fast, silent live C++20 code watcher inside F*cp.",
    "Inspect the numbered C++ code and latest test run result. Be concrete and specific (cite exact variable/line when possible). Never invent bugs that aren't in the code.",
    "If the code is still just an empty starter template, return status 'ok' with a short encouraging nudge.",
    spoilerRule,
    langRule,
    "No markdown, no LaTeX, no dollar signs. Return ONLY valid JSON:",
    '{"status":"ok|bug|edge_case|hint","headline":"<=10 words","detail":"1-2 crisp sentences","lineHint":"line 12 or null"}',
  ].join("\n");

  const userParts = [
    `Problem: ${d.problemKey} - ${d.problemName} (rating ${d.problemRating})`,
    d.pastedStatement ? `<statement>\n${d.pastedStatement.slice(0, 2200)}\n</statement>` : "",
    d.allowLogicHints && d.editorial
      ? `<internal_editorial>\nSummary: ${d.editorial.summary}\nPitfalls: ${d.editorial.pitfalls.join("; ")}\n</internal_editorial>`
      : "",
    d.runSummary ? `<latest_test_run>\n${d.runSummary}\n</latest_test_run>` : "",
    d.visionNotes ? `<vision_scanned_notes>\n${d.visionNotes}\n</vision_scanned_notes>` : "",
    `<numbered_cpp_code>\n${numberedCode(d.currentCode)}\n</numbered_cpp_code>`,
  ].filter(Boolean);

  try {
    const raw = await sarvamChat(
      [
        { role: "system", content: systemPrompt },
        { role: "user", content: userParts.join("\n\n") },
      ],
      {
        model: "sarvam-105b-conversations",
        temperature: 0.2,
        maxTokens: 220,
        timeoutMs: 12_000,
      }
    );
    const review = parseReviewJson(raw);
    const res = NextResponse.json({ review }, { headers: { "Cache-Control": "no-store" } });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("Code review error:", err instanceof Error ? err.message : err);
    const res = NextResponse.json({ error: "Code watch unavailable right now." }, { status: 502 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }
}
