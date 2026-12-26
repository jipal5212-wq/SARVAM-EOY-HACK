export function toSpeakableText(text: string): string {
  const clean = text
    .replace(/```[\s\S]*?```/g, " code snippet ")
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, "$1 over $2")
    .replace(/\$\$+|\$/g, "")
    .replace(/\\le\b/g, " less than or equal to ")
    .replace(/\\ge\b/g, " greater than or equal to ")
    .replace(/\\neq\b/g, " not equal to ")
    .replace(/\\cdot\b/g, " times ")
    .replace(/\\times\b/g, " times ")
    .replace(/\\log\b/g, " log ")
    .replace(/\\bmod\b/g, " mod ")
    .replace(/\\sum\b/g, " sum ")
    .replace(/\\min\b/g, " min ")
    .replace(/\\max\b/g, " max ")
    .replace(/([a-zA-Z])_\{?([a-zA-Z0-9]+)\}?/g, "$1 $2")
    .replace(/([a-zA-Z0-9]+)\^\{?([a-zA-Z0-9]+)\}?/g, "$1 to the power $2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean.slice(0, 600);
}

export function extractReadySentence(
  buffer: string
): { sentence: string; rest: string } | null {
  const trimmedStart = buffer.trimStart();
  if (trimmedStart.length < 18) return null;

  const boundary = trimmedStart.match(/^([\s\S]{16,}?[.?!।])(?:\s+|$)/);
  if (boundary) {
    const sentence = boundary[1].trim();
    const rest = trimmedStart.slice(boundary[0].length);
    return { sentence, rest };
  }

  const newlineIdx = trimmedStart.indexOf("\n");
  if (newlineIdx >= 16) {
    return {
      sentence: trimmedStart.slice(0, newlineIdx).trim(),
      rest: trimmedStart.slice(newlineIdx + 1),
    };
  }

  if (trimmedStart.length >= 115) {
    const commaIdx = trimmedStart.lastIndexOf(",", 115);
    const semiIdx = trimmedStart.lastIndexOf(";", 115);
    const spaceIdx = trimmedStart.lastIndexOf(" ", 115);
    const cut = Math.max(commaIdx, semiIdx, spaceIdx > 40 ? spaceIdx : -1);
    if (cut >= 30) {
      return {
        sentence: trimmedStart.slice(0, cut + 1).trim(),
        rest: trimmedStart.slice(cut + 1),
      };
    }
  }

  return null;
}
