import React from "react";

const KEYWORDS = new Set([
  "export", "default", "function", "const", "let", "var", "return", "import", "from", "async", "await",
  "if", "else", "for", "while", "new", "class", "extends", "true", "false", "null", "undefined", "type",
  "interface", "fn", "let", "mut", "pub", "use", "impl", "struct", "match",
]);

const TOKEN = /(\/\/.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(<\/?|\/?>)|([A-Za-z_$][\w$]*)(?=\s*=(?!=))|([A-Za-z_$][\w$]*)|(\b\d+(?:\.\d+)?\b)/gm;

function highlightJsxLine(line: string, keyBase: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let i = 0;
  let inTag = false;
  for (const m of line.matchAll(TOKEN)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(line.slice(last, idx));
    const [text, comment, str, bracket, attr, word, num] = m;
    let cls = "";
    if (comment) cls = "cm";
    else if (str) cls = "st";
    else if (bracket) {
      cls = "tg";
      inTag = !bracket.startsWith("</") && bracket !== "/>" && bracket !== ">";
      if (bracket === "/>" || bracket === ">") inTag = false;
    } else if (attr) cls = inTag ? "at" : "";
    else if (word) {
      if (KEYWORDS.has(word)) cls = "kw";
      else if (inTag && /^[A-Z]/.test(word)) cls = "fn";
      else if (inTag) cls = "tg";
      else if (line[idx + word.length] === "(") cls = "fn";
    } else if (num) cls = "nb";
    out.push(cls ? <span key={`${keyBase}-${i++}`} className={cls}>{text}</span> : text);
    last = idx + text.length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}

function highlightTermLine(line: string, keyBase: string): React.ReactNode[] {
  if (/^\s*[$>]\s/.test(line) || /^[\w.-]+@[\w.-]+\s*\$/.test(line)) {
    const m = line.match(/^([^$>]*[$>]\s?)(.*)$/);
    if (m) return [<span key={keyBase + "p"} className="pr">{m[1]}</span>, m[2]];
  }
  if (/^\s*[✓✔]/.test(line)) return [<span key={keyBase + "ok"} className="ok">{line}</span>];
  if (/^\s*[•·]/.test(line)) return [<span key={keyBase + "d"} className="cm">{line}</span>];
  return [line];
}

/** Lightweight highlighter for the seeded demo code / terminal previews on Live and Watch. */
export function CodeBlock({ code, tab }: { code: string; tab?: string | null }) {
  const terminal = !/\.(tsx?|jsx?|rs|py|go)$/.test(tab || "page.tsx");
  const lines = (code || "").split("\n");
  return (
    <pre style={{ margin: 0, fontFamily: "Geist Mono, monospace", fontSize: terminal ? 12.5 : 13.5, lineHeight: 1.75 }}>
      {lines.map((line, i) => (
        <React.Fragment key={i}>
          {terminal ? highlightTermLine(line, `l${i}`) : highlightJsxLine(line, `l${i}`)}
          {i < lines.length - 1 ? "\n" : ""}
        </React.Fragment>
      ))}
    </pre>
  );
}
