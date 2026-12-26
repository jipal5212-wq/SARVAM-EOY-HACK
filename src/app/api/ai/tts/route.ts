import { NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import {
  chatLangToSarvamCode,
  defaultTtsSpeakerForLang,
  sarvamTts,
} from "@/lib/sarvam";

const ALLOWED_SPEAKERS = [
  "simran_enhi_companion",
  "simran_en_conversation",
  "ishita_enhi_companion",
  "kavya_hi_conversational",
  "shalini_enhi_companion",
  "aparna_en_companion",
  "amit_hi_conversational",
  "aayan_hi_conversational",
] as const;

const ttsSchema = z.object({
  text: z.string().trim().min(1).max(1200),
  chatLang: z.enum(["hinglish", "hindi", "english"]),
  speaker: z.enum(ALLOWED_SPEAKERS).optional(),
});

export async function POST(req: Request) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const ip = getClientIp(req);
  const rl = checkDualRateLimit("ai-tts", `guest:${guestId}`, ip, 30, 60_000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Text-to-speech rate limit reached. Try again shortly.", resetAt: rl.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    const res = NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const parsed = ttsSchema.safeParse(body);
  if (!parsed.success) {
    const res = NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid TTS request." },
      { status: 400 }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const languageCode = chatLangToSarvamCode(parsed.data.chatLang);

  try {
    const result = await sarvamTts(
      parsed.data.text,
      languageCode,
      parsed.data.speaker ?? defaultTtsSpeakerForLang(languageCode)
    );
    const res = NextResponse.json({
      audioBase64: result.audioBase64,
      format: result.format,
      mimeType: result.mimeType,
      requestId: result.requestId,
    });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("TTS error:", err instanceof Error ? err.message : err);
    const res = NextResponse.json(
      { error: "Voice synthesis failed right now." },
      { status: 502 }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }
}
