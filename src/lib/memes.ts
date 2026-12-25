import memesRaw from "../../data/memes.json";
import type { MemeCard, MemeCategory } from "./types";

type RawMeme = Omit<MemeCard, "category">;
type MemePack = Record<MemeCategory, RawMeme[]>;

const memePack = memesRaw as MemePack;

export function getMemesByCategory(category: MemeCategory): MemeCard[] {
  const items = memePack[category] ?? [];
  return items.map((item) => ({ ...item, category }));
}

export function pickMeme(category: MemeCategory, seed?: number): MemeCard {
  const items = getMemesByCategory(category);
  if (items.length === 0) {
    return {
      id: `${category}-fallback`,
      caption: "code chalta rahe, vibes high rahein",
      subtext: "F*cp active",
      emoji: "⚡",
      accent: "#22d3ee",
      badge: "F*CP",
      category,
    };
  }
  const index =
    typeof seed === "number"
      ? Math.abs(Math.floor(seed)) % items.length
      : Math.floor(Math.random() * items.length);
  return items[index];
}

export function getAllMemes(): MemePack {
  return memePack;
}
