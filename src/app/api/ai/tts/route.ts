import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { readGuestId } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { chatLangToSarvamCode, sarvamTts } from "@/lib/sarvam";

const ttsSchema = z.object({
  text: z.string().trim().min(1).max(2400),
  chatLang: z.enum(["hinglish", "hindi", "english"]),
  speaker: z.string().trim().min(1).max(40).optional(),
});

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  const guestId = user ? null : await readGuestId(req);
  const actorId = user?.id ?? (guestId ? `guest:${guestId}` : null);
  if (!actorId) {
    return NextResponse.json({ error: "Open Solo first to start a session." }, { status: 401 });
  }

  const rl = checkRateLimit(`ai-tts:${actorId}`, 30, 60000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Text-to-speech rate limit reached. Try again shortly.", resetAt: rl.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = ttsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid TTS request." },
      { status: 400 }
    );
  }

  const languageCode = chatLangToSarvamCode(parsed.data.chatLang);

  try {
    const result = await sarvamTts(
      parsed.data.text,
      languageCode,
      parsed.data.speaker ?? "shubh"
    );
    return NextResponse.json({
      audioBase64: result.audioBase64,
      format: "wav",
      mimeType: result.mimeType,
      requestId: result.requestId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Text-to-speech failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
