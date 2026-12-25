import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { updateUser } from "@/lib/store";

const settingsSchema = z.object({
  seriousMode: z.boolean().optional(),
  chatLang: z.enum(["hinglish", "hindi", "english"]).optional(),
});

export async function PATCH(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid settings." },
      { status: 400 }
    );
  }

  const patch: { serious_mode?: boolean; chat_lang?: "hinglish" | "hindi" | "english" } = {};
  if (typeof parsed.data.seriousMode === "boolean") {
    patch.serious_mode = parsed.data.seriousMode;
  }
  if (parsed.data.chatLang) {
    patch.chat_lang = parsed.data.chatLang;
  }

  const updated = await updateUser(user.id, patch);
  if (!updated) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  return NextResponse.json({ user: updated });
}
