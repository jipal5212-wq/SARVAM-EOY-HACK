import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { buildProblemKey } from "@/lib/codeforces";
import { createMessage, hasUserUnlockedRoom, listRoomMessages } from "@/lib/store";

const postMessageSchema = z.object({
  content: z.string().trim().min(1).max(2000),
});

function parseProblemKey(contestId: string, index: string): string | null {
  const num = Number(contestId);
  const cleanIndex = index.trim().toUpperCase();
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  if (!/^[A-Z0-9]{1,4}$/.test(cleanIndex)) {
    return null;
  }
  return buildProblemKey(num, cleanIndex);
}

export async function GET(
  req: Request,
  context: { params: Promise<{ contestId: string; index: string }> }
) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { contestId, index } = await context.params;
  const problemKey = parseProblemKey(contestId, index);
  if (!problemKey) {
    return NextResponse.json({ error: "Invalid problem identifier." }, { status: 400 });
  }

  const unlocked = await hasUserUnlockedRoom(user.id, problemKey);
  if (!unlocked) {
    return NextResponse.json(
      {
        unlocked: false,
        problemKey,
        error: "Solve or abandon this problem first to unlock its discussion room.",
      },
      { status: 403 }
    );
  }

  const messages = await listRoomMessages(problemKey, user.blocked_user_ids);
  return NextResponse.json({ unlocked: true, problemKey, messages });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ contestId: string; index: string }> }
) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { contestId, index } = await context.params;
  const problemKey = parseProblemKey(contestId, index);
  if (!problemKey) {
    return NextResponse.json({ error: "Invalid problem identifier." }, { status: 400 });
  }

  const unlocked = await hasUserUnlockedRoom(user.id, problemKey);
  if (!unlocked) {
    return NextResponse.json(
      {
        unlocked: false,
        problemKey,
        error: "Solve or abandon this problem first to unlock its discussion room.",
      },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = postMessageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid message." },
      { status: 400 }
    );
  }

  const message = await createMessage({
    problem_key: problemKey,
    user_id: user.id,
    author_handle: user.cf_handle ?? user.display_name,
    role: "room",
    lang: user.chat_lang,
    content: parsed.data.content,
    source: "text",
  });

  return NextResponse.json({ message }, { status: 201 });
}
