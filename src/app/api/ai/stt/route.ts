import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { readGuestId } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { sarvamStt } from "@/lib/sarvam";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  const guestId = user ? null : await readGuestId(req);
  const actorId = user?.id ?? (guestId ? `guest:${guestId}` : null);
  if (!actorId) {
    return NextResponse.json({ error: "Open Solo first to start a session." }, { status: 401 });
  }

  const rl = checkRateLimit(`ai-stt:${actorId}`, 30, 60000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Speech-to-text rate limit reached. Try again shortly.", resetAt: rl.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const audio = formData.get("audio");
  if (!audio || !(audio instanceof Blob)) {
    return NextResponse.json({ error: "Audio file is required." }, { status: 400 });
  }

  if (audio.size === 0) {
    return NextResponse.json({ error: "Audio file is empty." }, { status: 400 });
  }

  if (audio.size > MAX_AUDIO_BYTES) {
    return NextResponse.json({ error: "Audio file exceeds 10 MB limit." }, { status: 413 });
  }

  const chatLangRaw = formData.get("chatLang");
  const chatLang = typeof chatLangRaw === "string" ? chatLangRaw : "";
  const languageCode =
    chatLang === "english" ? "en-IN" : chatLang === "hindi" ? "hi-IN" : "unknown";

  const arrayBuffer = await audio.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const filename = audio instanceof File && audio.name ? audio.name : "voice.webm";
  const mimeType = audio.type || "audio/webm";

  try {
    const result = await sarvamStt(buffer, filename, mimeType, languageCode, "codemix");
    return NextResponse.json({
      transcript: result.transcript,
      languageCode: result.languageCode,
      languageProbability: result.languageProbability,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Speech recognition failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
