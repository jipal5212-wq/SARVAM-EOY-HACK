import { NextRequest, NextResponse } from "next/server";
import { extractSampleTests } from "@/lib/cpp-runner";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { parseWithSarvamVision } from "@/lib/sarvam-vision";

export const maxDuration = 60;

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/tiff",
  "application/pdf",
]);

function normalizeDocMime(raw: string, filename: string): string | null {
  const clean = raw.split(";")[0]?.trim().toLowerCase() || "";
  if (clean === "image/jpg") return "image/jpeg";
  if (ALLOWED_TYPES.has(clean)) return clean;
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".tif") || lower.endsWith(".tiff")) return "image/tiff";
  if (lower.endsWith(".pdf")) return "application/pdf";
  return null;
}

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const rl = checkDualRateLimit("vision_parse", `guest:${guestId}`, getClientIp(req), 8, 60_000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Vision scan rate limit reached. Wait a moment.", resetAt: rl.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const file = form.get("file");
  if (!file || !(file instanceof Blob)) {
    return NextResponse.json({ error: "Upload a PNG, JPEG, TIFF, or PDF file." }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "Uploaded file is empty." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File exceeds 8 MB limit." }, { status: 413 });
  }

  const filename = file instanceof File && file.name ? file.name : "scan.png";
  const mimeType = normalizeDocMime(file.type || "", filename);
  if (!mimeType) {
    return NextResponse.json(
      { error: "Unsupported format. Use PNG, JPEG, TIFF, or PDF." },
      { status: 400 }
    );
  }

  const chatLang = String(form.get("chatLang") ?? "");
  const languageCode = chatLang === "hindi" ? "hi-IN" : "en-IN";
  const extractSamples = form.get("extractSamples") === "true";

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const result = await parseWithSarvamVision(buf, filename, mimeType, languageCode);
    const samples = extractSamples && result.text ? extractSampleTests(result.text) : [];
    const res = NextResponse.json({
      text: result.text,
      pages: result.pages,
      blocksCount: result.blocksCount,
      jobId: result.jobId,
      samples,
    });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("Vision parse error:", err instanceof Error ? err.message : err);
    const msg =
      err instanceof Error && /timed out|could not parse/i.test(err.message)
        ? err.message
        : "Sarvam Vision could not read this file right now.";
    const res = NextResponse.json({ error: msg }, { status: 502 });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }
}
