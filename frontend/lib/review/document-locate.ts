export type DocumentLocateTarget = { text: string; context?: string };

export function normalizeDocumentText(value: string) {
  return value.normalize("NFKC").replace(/[­​-‍﻿]/g, "").replace(/\s+/g, " ").trim();
}

function compact(value: string) {
  return normalizeDocumentText(value).replace(/\s/g, "");
}

/**
 * Finds a clause in the text runs of a PDF. PDF runs rarely keep the original
 * spacing, so the comparison ignores whitespace. Returns the first and last run
 * (indexes into `runs`) that the match covers, or null when it is not found.
 */
export function locateTextRuns(runs: string[], target: DocumentLocateTarget) {
  const owners: number[] = [];
  let documentText = "";
  runs.forEach((run, index) => {
    const value = compact(run);
    documentText += value;
    for (let i = 0; i < value.length; i += 1) owners.push(index);
  });
  if (!documentText) return null;
  const toRuns = (start: number, length: number) => ({ first: owners[start], last: owners[start + length - 1] });

  const quote = compact(target.text);
  if (!quote) return null;
  if (target.context !== undefined) {
    // The quote may appear in several articles; locate its clause before the quote.
    const context = compact(target.context);
    const contextStart = context ? documentText.indexOf(context) : -1;
    const quoteStart = context.indexOf(quote);
    if (contextStart < 0 || quoteStart < 0 || documentText.indexOf(context, contextStart + 1) >= 0) return null;
    return toRuns(contextStart + quoteStart, quote.length);
  }

  if (quote.length >= 8) {
    const start = documentText.indexOf(quote);
    if (start >= 0) return toRuns(start, quote.length);
  }
  // Same rule as the DOCX preview: fall back to the first recognisable line.
  const lines = target.text.split(/\r?\n/).map(normalizeDocumentText).filter((line) => line.length >= 8).slice(0, 8);
  for (const line of lines) {
    const value = compact(line.slice(0, 120));
    const start = documentText.indexOf(value);
    if (value && start >= 0) return toRuns(start, value.length);
  }
  return null;
}
