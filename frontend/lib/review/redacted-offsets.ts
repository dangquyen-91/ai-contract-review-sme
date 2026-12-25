export type DisplaySpan = {
  start: number;
  end: number;
  sourceStart?: number;
  sourceEnd?: number;
};

type MappedSpan = { start: number; end: number; sourceStart: number; sourceEnd: number };

/** Returns the spans sorted by source position, or null when the server sent no source offsets. */
export function mappableSpans(spans: DisplaySpan[] | undefined): MappedSpan[] | null {
  const list = spans ?? [];
  if (!list.every((span) => Number.isInteger(span.sourceStart) && Number.isInteger(span.sourceEnd))) return null;
  return (list as MappedSpan[]).slice().sort((a, b) => a.sourceStart - b.sourceStart);
}

/**
 * Maps an offset in the extracted text to the masked text. An offset inside a
 * hidden value snaps to the start or end of its replacement.
 */
export function toDisplayOffset(offset: number, spans: MappedSpan[], edge: "start" | "end"): number {
  let shift = 0;
  for (const span of spans) {
    if (offset <= span.sourceStart) break;
    if (offset >= span.sourceEnd) {
      shift = span.end - span.sourceEnd;
      continue;
    }
    return edge === "start" ? span.start : span.end;
  }
  return offset + shift;
}

export function toDisplayRange(start: number, end: number, spans: MappedSpan[]) {
  return { start: toDisplayOffset(start, spans, "start"), end: toDisplayOffset(end, spans, "end") };
}
