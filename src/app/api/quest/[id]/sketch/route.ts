import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getQuestById, upsertSketch } from "@/lib/store";

const sketchSchema = z.object({
  data: z.record(z.string(), z.unknown()),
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

  const parsed = sketchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid sketch payload." },
      { status: 400 }
    );
  }

  const serialized = JSON.stringify(parsed.data.data);
  if (serialized.length > 500000) {
    return NextResponse.json({ error: "Sketch payload too large." }, { status: 413 });
  }

  const sketch = await upsertSketch({
    quest_id: quest.id,
    user_id: user.id,
    scene_json: parsed.data.data,
  });

  return NextResponse.json({ sketch });
}
