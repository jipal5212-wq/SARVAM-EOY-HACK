export function formatCppCode(source: string, indentSize: number = 4): string {
  const unit = " ".repeat(indentSize);
  const rawLines = source.replace(/\r\n/g, "\n").split("\n");
  const expanded: string[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      expanded.push("");
      continue;
    }
    if (trimmed.startsWith("#")) {
      expanded.push(trimmed);
      continue;
    }

    let inStr = false;
    let inChar = false;
    let inLineComment = false;
    let inBlockComment = false;
    let parenDepth = 0;
    let current = "";

    for (let i = 0; i < trimmed.length; i += 1) {
      const ch = trimmed[i];
      const next = trimmed[i + 1] ?? "";
      const prev = i > 0 ? trimmed[i - 1] : "";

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
        if (ch === '"' && prev !== "\\") {
          inStr = false;
        }
        continue;
      }
      if (inChar) {
        current += ch;
        if (ch === "'" && prev !== "\\") {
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
      if (ch === '"') {
        inStr = true;
        current += ch;
        continue;
      }
      if (ch === "'") {
        inChar = true;
        current += ch;
        continue;
      }
      if (ch === "(") parenDepth += 1;
      if (ch === ")" && parenDepth > 0) parenDepth -= 1;

      if (parenDepth === 0 && ch === "{") {
        const before = current.trimEnd();
        const closePos = trimmed.indexOf("}", i + 1);
        const isInlineInit =
          closePos !== -1 &&
          (before.endsWith("=") || before.endsWith("return") || before.endsWith("(") || before.endsWith(",") || !trimmed.slice(i + 1, closePos).includes(";"));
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
      if (line.includes("*/")) inBlock = false;
      continue;
    }

    if (line.startsWith("#")) {
      out.push(line);
      continue;
    }

    const startsClose = line.startsWith("}");
    const isLabel = /^(public|private|protected)\s*:/.test(line) || /^(case\b.*|default)\s*:/.test(line);
    const effectiveDepth = startsClose
      ? Math.max(0, depth - 1)
      : isLabel
        ? Math.max(0, depth - 1)
        : depth;

    out.push(`${unit.repeat(effectiveDepth)}${line}`);

    if (line.includes("/*") && !line.includes("*/")) {
      inBlock = true;
    }

    let delta = 0;
    let inStr = false;
    let inChar = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      const next = line[i + 1] ?? "";
      const prev = i > 0 ? line[i - 1] : "";
      if (!inStr && !inChar && ch === "/" && next === "/") break;
      if (!inChar && ch === '"' && prev !== "\\") inStr = !inStr;
      if (!inStr && ch === "'" && prev !== "\\") inChar = !inChar;
      if (!inStr && !inChar) {
        if (ch === "{") delta += 1;
        if (ch === "}") delta -= 1;
      }
    }
    depth = Math.max(0, depth + delta);
  }

  while (out.length > 0 && out[out.length - 1] === "") {
    out.pop();
  }

  return `${out.join("\n")}\n`;
}
