import { NextResponse } from "next/server";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { sarvamStt } from "@/lib/sarvam";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_RE = /^(audio\/|video\/webm|application\/octet-stream)/i;

function normalizeAudioMime(raw: string): { mime: string; ext: string } {
  const base = raw.split(";")[0]?.trim().toLowerCase() || "audio/webm";
  if (base === "audio/x-wav" || base === "audio/wave" || base === "audio/wav") {
    return { mime: "audio/wav", ext: "wav" };
  }
  if (base === "video/webm" || base === "audio/webm") {
    return { mime: "audio/webm", ext: "webm" };
  }
  if (base === "audio/mp4" || base === "audio/m4a" || base === "audio/x-m4a") {
    return { mime: "audio/mp4", ext: "mp4" };
  }
  if (base === "audio/ogg" || base === "audio/opus") {
    return { mime: "audio/ogg", ext: "ogg" };
  }
  if (base === "audio/mpeg" || base === "audio/mp3") {
    return { mime: "audio/mpeg", ext: "mp3" };
  }
  if (base === "audio/flac") {
    return { mime: "audio/flac", ext: "flac" };
  }
  return { mime: "audio/webm", ext: "webm" };
}

export async function POST(req: Request) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const ip = getClientIp(req);
  const rl = checkDualRateLimit("ai-stt", `guest:${guestId}`, ip, 30, 60_000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Speech-to-text rate limit reached. Try again shortly.", resetAt: rl.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    const res = NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const audio = formData.get("audio");
  if (!audio || !(audio instanceof Blob)) {
    const res = NextResponse.json({ error: "Audio file is required." }, { status: 400 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  if (audio.size === 0) {
    const res = NextResponse.json({ error: "Audio file is empty." }, { status: 400 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  if (audio.size > MAX_AUDIO_BYTES) {
    const res = NextResponse.json({ error: "Audio file exceeds 10 MB limit." }, { status: 413 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const rawMime = audio.type || "audio/webm";
  if (!ALLOWED_MIME_RE.test(rawMime)) {
    const res = NextResponse.json({ error: "Unsupported audio format." }, { status: 400 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }
  const { mime: mimeType, ext } = normalizeAudioMime(rawMime);

  const chatLangRaw = formData.get("chatLang");
  const chatLang = typeof chatLangRaw === "string" ? chatLangRaw : "";
  const languageCode =
    chatLang === "english" ? "en-IN" : chatLang === "hindi" ? "hi-IN" : "unknown";

  const buffer = Buffer.from(await audio.arrayBuffer());
  const rawName = audio instanceof File && audio.name ? audio.name : `voice.${ext}`;
  const filename = rawName.includes(".") ? rawName : `voice.${ext}`;

  try {
    const result = await sarvamStt(buffer, filename, mimeType, languageCode, "codemix");
    const res = NextResponse.json({
      transcript: result.transcript,
      languageCode: result.languageCode,
      languageProbability: result.languageProbability,
    });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("STT error:", err instanceof Error ? err.message : err);
    const res = NextResponse.json(
      { error: "Speech recognition failed. Please try again." },
      { status: 502 }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }
}
