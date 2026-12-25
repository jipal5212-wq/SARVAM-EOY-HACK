import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getQuestById, updateQuest } from "@/lib/store";
import { toQuestView } from "@/lib/timer";

const statementSchema = z.object({
  pastedStatement: z.string().max(20000),
  sampleInput: z.string().max(10000).optional(),
  sampleOutput: z.string().max(10000).optional(),
});

export async function PATCH(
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

  const parsed = statementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid statement payload." },
      { status: 400 }
    );
  }

  const updated = await updateQuest(quest.id, {
    pasted_statement: parsed.data.pastedStatement,
    sample_input: parsed.data.sampleInput ?? quest.sample_input,
    sample_output: parsed.data.sampleOutput ?? quest.sample_output,
  });

  if (!updated) {
    return NextResponse.json({ error: "Quest not found." }, { status: 404 });
  }

  return NextResponse.json({ quest: toQuestView(updated) });
}
