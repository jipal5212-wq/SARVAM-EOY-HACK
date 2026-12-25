import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getUserInfo } from "@/lib/codeforces";
import { getUserByHandle, listFriendships, upsertFriendship } from "@/lib/store";
import type { FriendshipRecord, LeaderboardEntry, UserRecord } from "@/lib/types";

const addFriendSchema = z.object({
  handle: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9_.-]+$/, "Invalid Codeforces handle."),
});

function buildLeaderboard(user: UserRecord, friends: FriendshipRecord[]): LeaderboardEntry[] {
  const blocked = new Set(user.blocked_user_ids);
  const rows: Array<Omit<LeaderboardEntry, "rank">> = [];

  if (user.cf_handle) {
    rows.push({
      handle: user.cf_handle,
      rating: user.cf_rating,
      streak: user.streak_current,
      solved: user.total_solved,
      isSelf: true,
    });
  } else {
    rows.push({
      handle: user.display_name,
      rating: user.cf_rating,
      streak: user.streak_current,
      solved: user.total_solved,
      isSelf: true,
    });
  }

  for (const f of friends) {
    if (f.status === "blocked") continue;
    if (f.friend_user_id && blocked.has(f.friend_user_id)) continue;
    rows.push({
      handle: f.friend_handle,
      rating: f.friend_rating,
      streak: f.friend_streak,
      solved: f.friend_solved,
      isSelf: false,
    });
  }

  rows.sort((a, b) => {
    if (b.streak !== a.streak) return b.streak - a.streak;
    if (b.solved !== a.solved) return b.solved - a.solved;
    return b.rating - a.rating;
  });

  return rows.map((row, idx) => ({
    rank: idx + 1,
    ...row,
  }));
}

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const friends = await listFriendships(user.id);
  const leaderboard = buildLeaderboard(user, friends);
  return NextResponse.json({ friends, leaderboard });
}

export async function POST(req: Request) {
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

  const parsed = addFriendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid handle." },
      { status: 400 }
    );
  }

  if (
    user.cf_handle &&
    user.cf_handle.toLowerCase() === parsed.data.handle.toLowerCase()
  ) {
    return NextResponse.json(
      { error: "You are already on your own leaderboard." },
      { status: 400 }
    );
  }

  let cfInfo;
  try {
    cfInfo = await getUserInfo(parsed.data.handle);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Codeforces handle not found.";
    return NextResponse.json({ error: message }, { status: 404 });
  }

  const localUser = await getUserByHandle(cfInfo.handle);

  const friend = await upsertFriendship({
    user_id: user.id,
    friend_user_id: localUser?.id ?? null,
    friend_handle: cfInfo.handle,
    friend_rating: cfInfo.rating,
    friend_streak: localUser?.streak_current ?? 0,
    friend_solved: localUser?.total_solved ?? 0,
    status: "active",
  });

  const friends = await listFriendships(user.id);
  const leaderboard = buildLeaderboard(user, friends);

  return NextResponse.json({ friend, friends, leaderboard }, { status: 201 });
}
