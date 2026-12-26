function isEscaped(str: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && str[i] === "\\"; i -= 1) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function isDigitSeparator(str: string, index: number): boolean {
  const prev = index > 0 ? str[index - 1] : "";
  const next = index + 1 < str.length ? str[index + 1] : "";
  return /[0-9a-fA-F]/.test(prev) && /[0-9a-fA-F]/.test(next);
}

function findMatchingBrace(str: string, openIndex: number): number {
  let depth = 0;
  let inStr = false;
  let inChar = false;
  for (let i = openIndex; i < str.length; i += 1) {
    const ch = str[i];
    if (inStr) {
      if (ch === '"' && !isEscaped(str, i)) inStr = false;
      continue;
    }
    if (inChar) {
      if (ch === "'" && !isEscaped(str, i)) inChar = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === "'" && !isDigitSeparator(str, i)) {
      inChar = true;
      continue;
    }
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function computeBraceDelta(
  line: string,
  startInBlock: boolean
): { delta: number; endInBlock: boolean } {
  let delta = 0;
  let inStr = false;
  let inChar = false;
  let inBlock = startInBlock;
  let rawEnd: string | null = null;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    const next = line[i + 1] ?? "";

    if (rawEnd !== null) {
      if (line.startsWith(rawEnd, i)) {
        i += rawEnd.length - 1;
        rawEnd = null;
      }
      continue;
    }
    if (inBlock) {
      if (ch === "*" && next === "/") {
        i += 1;
        inBlock = false;
      }
      continue;
    }
    if (inStr) {
      if (ch === '"' && !isEscaped(line, i)) inStr = false;
      continue;
    }
    if (inChar) {
      if (ch === "'" && !isEscaped(line, i)) inChar = false;
      continue;
    }
    if (ch === "/" && next === "/") {
      break;
    }
    if (ch === "/" && next === "*") {
      i += 1;
      inBlock = true;
      continue;
    }
    if (ch === "R" && next === '"') {
      const paren = line.indexOf("(", i + 2);
      if (paren !== -1) {
        const delim = line.slice(i + 2, paren);
        if (!/[\s()\\]/.test(delim)) {
          rawEnd = `)${delim}"`;
          i = paren;
          continue;
        }
      }
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === "'" && !isDigitSeparator(line, i)) {
      inChar = true;
      continue;
    }
    if (ch === "{") delta += 1;
    if (ch === "}") delta -= 1;
  }

  return { delta, endInBlock: inBlock };
}

export function formatCppCode(source: string, indentSize: number = 4): string {
  const unit = " ".repeat(indentSize);
  const rawLines = source.replace(/\r\n/g, "\n").split("\n");
  const expanded: string[] = [];
  let inBlockComment = false;
  let rawStringEnd: string | null = null;

  for (const rawLine of rawLines) {
    if (rawStringEnd !== null) {
      expanded.push(rawLine);
      if (rawLine.includes(rawStringEnd)) {
        rawStringEnd = null;
      }
      continue;
    }

    const trimmed = rawLine.trim();
    if (!trimmed) {
      expanded.push("");
      continue;
    }
    if (inBlockComment) {
      expanded.push(trimmed);
      if (trimmed.includes("*/")) {
        inBlockComment = false;
      }
      continue;
    }
    if (trimmed.startsWith("#")) {
      expanded.push(trimmed);
      continue;
    }

    let inStr = false;
    let inChar = false;
    let inLineComment = false;
    let parenDepth = 0;
    let current = "";

    for (let i = 0; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      const next = trimmed[i + 1] ?? "";

      if (rawStringEnd !== null) {
        current += ch;
        if (trimmed.startsWith(rawStringEnd, i)) {
          current += rawStringEnd.slice(1);
          i += rawStringEnd.length - 1;
          rawStringEnd = null;
        }
        continue;
      }
      if (inLineComment) {
        current += ch;
        continue;
      }
      if (inBlockComment) {
        current += ch;
        if (ch === "*" && next === "/") {
          current += next;
          i += 1;
          inBlockComment = false;
        }
        continue;
      }
      if (inStr) {
        current += ch;
        if (ch === '"' && !isEscaped(trimmed, i)) {
          inStr = false;
        }
        continue;
      }
      if (inChar) {
        current += ch;
        if (ch === "'" && !isEscaped(trimmed, i)) {
          inChar = false;
        }
        continue;
      }

      if (ch === "/" && next === "/") {
        current += "//";
        i += 1;
        inLineComment = true;
        continue;
      }
      if (ch === "/" && next === "*") {
        current += "/*";
        i += 1;
        inBlockComment = true;
        continue;
      }
      if (ch === "R" && next === '"') {
        const paren = trimmed.indexOf("(", i + 2);
        if (paren !== -1) {
          const delim = trimmed.slice(i + 2, paren);
          if (!/[\s()\\]/.test(delim)) {
            rawStringEnd = `)${delim}"`;
            current += trimmed.slice(i, paren + 1);
            i = paren;
            continue;
          }
        }
      }
      if (ch === '"') {
        inStr = true;
        current += ch;
        continue;
      }
      if (ch === "'" && !isDigitSeparator(trimmed, i)) {
        inChar = true;
        current += ch;
        continue;
      }
      if (ch === "(") parenDepth += 1;
      if (ch === ")" && parenDepth > 0) parenDepth -= 1;

      if (parenDepth === 0 && ch === "{") {
        const before = current.trimEnd();
        const closePos = findMatchingBrace(trimmed, i);
        const inside = closePos !== -1 ? trimmed.slice(i + 1, closePos) : "";
        const initPrefix =
          before.endsWith("=") ||
          before.endsWith("return") ||
          before.endsWith("(") ||
          before.endsWith(",") ||
          before.endsWith(":") ||
          before.endsWith("{");
        const isInlineInit = closePos !== -1 && (initPrefix || !inside.includes(";"));
        if (isInlineInit) {
          current += trimmed.slice(i, closePos + 1);
          i = closePos;
          continue;
        }
        current = before ? `${before} {` : "{";
        expanded.push(current.trim());
        current = "";
        continue;
      }
      if (parenDepth === 0 && ch === "}") {
        if (current.trim()) {
          expanded.push(current.trim());
          current = "";
        }
        if (next === ";") {
          expanded.push("};");
          i += 1;
        } else if (next === ",") {
          expanded.push("},");
          i += 1;
        } else {
          expanded.push("}");
        }
        continue;
      }
      if (parenDepth === 0 && ch === ";") {
        current += ";";
        const rest = trimmed.slice(i + 1).trim();
        if (rest && !rest.startsWith("}") && !rest.startsWith("//") && !rest.startsWith("/*")) {
          expanded.push(current.trim());
          current = "";
        }
        continue;
      }

      current += ch;
    }

    if (current.trim()) {
      expanded.push(current.trim());
    }
  }

  let depth = 0;
  let inBlock = false;
  let prevBlank = false;
  const out: string[] = [];

  for (const line of expanded) {
    if (!line) {
      if (out.length > 0 && !prevBlank) {
        out.push("");
      }
      prevBlank = true;
      continue;
    }
    prevBlank = false;

    if (inBlock) {
      out.push(`${unit.repeat(depth)}${line}`);
      const res = computeBraceDelta(line, true);
      inBlock = res.endInBlock;
      depth = Math.max(0, depth + res.delta);
      continue;
    }

    if (line.startsWith("#")) {
      out.push(line);
      continue;
    }

    const startsClose = line.startsWith("}");
    const isLabel =
      /^(public|private|protected)\s*:/.test(line) || /^(case\b.*|default)\s*:/.test(line);
    const effectiveDepth = startsClose || isLabel ? Math.max(0, depth - 1) : depth;

    out.push(`${unit.repeat(effectiveDepth)}${line}`);

    const res = computeBraceDelta(line, false);
    inBlock = res.endInBlock;
    depth = Math.max(0, depth + res.delta);
  }

  while (out.length > 0 && out[out.length - 1] === "") {
    out.pop();
  }

  return `${out.join("\n")}\n`;
}
