import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { blockUser } from "@/lib/store";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id.trim()) {
    return NextResponse.json({ error: "Target user ID is required." }, { status: 400 });
  }

  if (id === user.id) {
    return NextResponse.json({ error: "You cannot block yourself." }, { status: 400 });
  }

  const updated = await blockUser(user.id, id);
  if (!updated) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  return NextResponse.json({ user: updated, blockedUserId: id });
}
