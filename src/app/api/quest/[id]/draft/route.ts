import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getQuestById, upsertCodeDraft } from "@/lib/store";

const draftSchema = z.object({
  language: z.enum(["cpp", "python", "java"]),
  code: z.string().max(100000),
});

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const quest = await getQuestById(id);
  if (!quest || quest.user_id !== user.id) {
    return NextResponse.json({ error: "Quest not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = draftSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid draft payload." },
      { status: 400 }
    );
  }

  const draft = await upsertCodeDraft({
    quest_id: quest.id,
    user_id: user.id,
    language: parsed.data.language,
    code: parsed.data.code,
  });

  return NextResponse.json({ draft });
}
