import type { LegalHierarchyLevel, LegalStoredChunk } from "@/types/legal-sources";
import { normalizeLegalSearch } from "./legal-source-filtering";

export type LegalHeading = { level: LegalHierarchyLevel; number: string; title: string | null };

export type LegalArticlePiece = { ref: string; embedded: boolean };

export type LegalArticle = {
  id: string;
  key: string | null;
  label: string;
  title: string | null;
  hierarchy: LegalHeading[];
  text: string;
  pieces: LegalArticlePiece[];
  embedded: boolean;
  search: string;
};

export type LegalArticleGroup = { key: string; headings: LegalHeading[]; articles: LegalArticle[] };

const levelLabels: Record<LegalHierarchyLevel, string> = { part: "Phần", chapter: "Chương", section: "Mục", subsection: "Tiểu mục" };

export function headingText(heading: LegalHeading) {
  return `${levelLabels[heading.level]} ${heading.number}${heading.title ? `. ${heading.title}` : ""}`;
}

export function articleHeading(article: LegalArticle) {
  return article.title ? `${article.label}. ${article.title}` : article.label;
}

function bodyLines(chunk: LegalStoredChunk) {
  const lines = chunk.text.replace(/\r\n/g, "\n").split("\n");
  if (chunk.articleKey && /^Điều\s/i.test(lines[0]?.trim() ?? "")) lines.shift();
  return lines;
}

function sharedLines(first: string[], next: string[]) {
  let count = 0;
  while (count < first.length && count < next.length && first[count].trim() === next[count].trim()) count += 1;
  return count;
}

function pieceRef(chunk: LegalStoredChunk) {
  const rest = chunk.articleRef?.replace(/^Điều\s+[^,]+,?\s*/i, "").trim();
  if (rest) return rest;
  if (chunk.clauseFrom && chunk.clauseTo) return chunk.clauseFrom === chunk.clauseTo ? `khoản ${chunk.clauseFrom}` : `khoản ${chunk.clauseFrom}-${chunk.clauseTo}`;
  return "cả điều";
}

function hierarchyKey(hierarchy: LegalHeading[]) {
  return hierarchy.map((heading) => `${heading.level}:${heading.number}`).join("/");
}

export function buildLegalArticles(chunks: LegalStoredChunk[]): LegalArticle[] {
  const runs: LegalStoredChunk[][] = [];
  for (const chunk of [...chunks].sort((a, b) => a.order - b.order)) {
    const last = runs.at(-1);
    if (last && last[0].articleKey === chunk.articleKey) last.push(chunk);
    else runs.push([chunk]);
  }
  const used = new Map<string, number>();
  return runs.map((run) => {
    const [first] = run;
    const firstLines = bodyLines(first);
    const lines = [...firstLines];
    for (const chunk of run.slice(1)) {
      const next = bodyLines(chunk);
      lines.push(...next.slice(sharedLines(firstLines, next)));
    }
    const key = first.articleKey;
    const base = key ? `dieu-${key.toLowerCase()}` : "doan";
    const seen = used.get(base) ?? 0;
    used.set(base, seen + 1);
    const label = key ? `Điều ${key}` : "Đoạn không thuộc điều nào";
    const title = first.articleTitle;
    const text = lines.join("\n").trim();
    return {
      id: seen ? `${base}-${seen + 1}` : base,
      key,
      label,
      title,
      hierarchy: first.hierarchy ?? [],
      text,
      pieces: run.map((chunk) => ({ ref: pieceRef(chunk), embedded: chunk.embedded })),
      embedded: run.every((chunk) => chunk.embedded),
      search: normalizeLegalSearch(`${label} ${title ?? ""} ${text}`),
    };
  });
}

export function matchLegalArticles(articles: LegalArticle[], query: string) {
  const term = normalizeLegalSearch(query);
  if (!term) return articles;
  const number = term.match(/^(?:dieu\s*)?(\d+[a-z]?)$/);
  if (number) {
    const exact = articles.filter((article) => article.key?.toLowerCase() === number[1]);
    if (exact.length) return exact;
  }
  return articles.filter((article) => article.search.includes(term));
}

export function groupLegalArticles(articles: LegalArticle[]): LegalArticleGroup[] {
  const groups: (LegalArticleGroup & { path: string })[] = [];
  for (const article of articles) {
    const path = hierarchyKey(article.hierarchy);
    const last = groups.at(-1);
    if (last && last.path === path) last.articles.push(article);
    else groups.push({ path, key: `${path}#${groups.length}`, headings: article.hierarchy, articles: [article] });
  }
  return groups.map(({ key, headings, articles: items }) => ({ key, headings, articles: items }));
}
