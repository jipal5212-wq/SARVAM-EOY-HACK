import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { reportMessage } from "@/lib/store";

const reportSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  let reason = "inappropriate";
  try {
    const raw = await req.text();
    if (raw.trim()) {
      const parsed = reportSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid report payload." },
          { status: 400 }
        );
      }
      if (parsed.data.reason) {
        reason = parsed.data.reason;
      }
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const updated = await reportMessage(id, user.id, reason);
  if (!updated) {
    return NextResponse.json({ error: "Message not found." }, { status: 404 });
  }

  return NextResponse.json({ message: updated, reported: true });
}
