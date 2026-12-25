import { NextResponse } from "next/server";
import { getAllMemes, getMemesByCategory } from "@/lib/memes";
import type { MemeCategory } from "@/lib/types";

const VALID_CATEGORIES = new Set<MemeCategory>([
  "timer_start",
  "hint_unlocked",
  "voice_unlocked",
  "accepted",
  "wrong_answer",
  "streak_lost",
  "early_bonus",
  "abandoned",
]);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const category = url.searchParams.get("category");

  if (!category) {
    return NextResponse.json({ memes: getAllMemes() });
  }

  if (!VALID_CATEGORIES.has(category as MemeCategory)) {
    return NextResponse.json({ error: "Invalid meme category." }, { status: 400 });
  }

  return NextResponse.json({
    category,
    memes: getMemesByCategory(category as MemeCategory),
  });
}
