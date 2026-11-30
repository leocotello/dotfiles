import { Fragment } from "react";

export interface HighlightPart {
  text: string;
  match: boolean;
}

/** Lower-case, accents stripped, one character at a time (so offsets map back to the source). */
function foldChar(char: string): string {
  return char.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * Splits `text` into matching and non-matching parts for `query`: every occurrence of the whole
 * query, case- and accent-insensitive (the way search matches), so "sao" marks "São" in
 * "São Paulo". An empty query gives the text as one part.
 */
export function highlightParts(text: string, query: string): HighlightPart[] {
  const needle = Array.from(query.trim()).map(foldChar).join("");
  if (!needle || !text) return text ? [{ text, match: false }] : [];

  // folded[i] is the folded form of source character i; offsets[k] is the source index of folded char k.
  const chars = Array.from(text);
  let haystack = "";
  const offsets: number[] = [];
  chars.forEach((char, index) => {
    const folded = foldChar(char);
    haystack += folded;
    for (let k = 0; k < folded.length; k += 1) offsets.push(index);
  });

  const parts: HighlightPart[] = [];
  let cursor = 0;
  let from = haystack.indexOf(needle);
  while (from !== -1) {
    const start = offsets[from];
    const end = offsets[from + needle.length - 1] + 1;
    if (start >= cursor) {
      if (start > cursor) parts.push({ text: chars.slice(cursor, start).join(""), match: false });
      parts.push({ text: chars.slice(start, end).join(""), match: true });
      cursor = end;
    }
    from = haystack.indexOf(needle, from + needle.length);
  }
  if (cursor < chars.length) parts.push({ text: chars.slice(cursor).join(""), match: false });
  return parts;
}

/** `text` with the parts matching `query` in a `<mark>`. */
export function Highlight({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlightParts(text, query).map((part, index) =>
        part.match ? (
          <mark key={index} className="text-ink rounded-xs bg-accent-subtle font-semibold">
            {part.text}
          </mark>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}
