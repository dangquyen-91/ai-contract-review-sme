"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ListTree, Search, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { legalSourceStatuses } from "@/config/legal-source-display";
import { useLegalSourceArticles } from "@/hooks/legal-sources/use-legal-sources";
import {
  articleHeading,
  buildLegalArticles,
  groupLegalArticles,
  headingText,
  matchLegalArticles,
  type LegalArticle,
  type LegalArticleGroup,
} from "@/lib/legal-sources/legal-source-articles";
import type { LegalSourceText } from "@/types/legal-sources";

function statusVariant(status?: string) {
  if (status === "in_force") return "success";
  if (status === "repealed") return "danger";
  if (status === "amended") return "warning";
  return "neutral";
}

function groupTitle(group: LegalArticleGroup) {
  return group.headings.length ? group.headings.map(headingText).join(" › ") : "Không thuộc chương nào";
}

function ReaderSummary({ data, articleCount }: { data: LegalSourceText; articleCount: number }) {
  const { source, chunks } = data;
  const embedded = chunks.filter((chunk) => chunk.embedded).length;
  const pending = chunks.length - embedded;
  const missing = source.coverage?.missingRanges ?? [];
  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap gap-2">
        <Badge variant={statusVariant(source.status)}>
          {source.status ? legalSourceStatuses[source.status] : "Chưa rõ hiệu lực"}
        </Badge>
        <Badge variant="neutral">{source.textKind === "consolidated" ? "Văn bản hợp nhất" : "Văn bản gốc"}</Badge>
        {source.documentNumber && <Badge variant="outline">Số hiệu {source.documentNumber}</Badge>}
      </div>
      <p className="text-ui text-muted-foreground">
        Đây là nội dung hệ thống đã lưu sau khi phân tích văn bản. Khi rà soát hợp đồng và trả lời chat, AI tìm và trích dẫn đúng các đoạn này, không đọc tệp gốc.
        Trang chỉ để đọc; muốn sửa nội dung, dùng Thay nội dung hoặc Phân tích lại ở trang chi tiết.
      </p>
      <p className="text-ui font-medium">
        {articleCount} điều · {chunks.length} đoạn đã lưu · {embedded}/{chunks.length} đoạn đã xử lý xong
      </p>
      {pending > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-ui text-amber-900">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Còn {pending} đoạn chưa xử lý xong, nên AI chưa tìm thấy các đoạn đó khi rà soát và chat.
        </p>
      )}
      {missing.length > 0 && (
        <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-ui text-amber-900">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Kho thiếu các điều: {missing.join(", ")}.
        </p>
      )}
    </section>
  );
}

function TableOfContents({ groups, searching }: { groups: LegalArticleGroup[]; searching: boolean }) {
  return (
    <nav aria-label="Mục lục văn bản" className="space-y-1 text-ui">
      {groups.map((group) => (
        <details key={`${group.key}-${searching ? "s" : "n"}`} open={searching || groups.length === 1} className="group rounded-lg">
          <summary className="cursor-pointer rounded-lg px-2 py-1.5 font-medium hover:bg-muted">
            {groupTitle(group)}
            <span className="ml-1 font-normal text-muted-foreground">({group.articles.length})</span>
          </summary>
          <ul className="mb-2 ml-2 space-y-0.5 border-l border-border pl-2">
            {group.articles.map((article) => (
              <li key={article.id}>
                <a href={`#${article.id}`} className="block truncate rounded px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground" title={articleHeading(article)}>
                  {articleHeading(article)}
                  {!article.embedded && <span className="ml-1 text-amber-700">•</span>}
                </a>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </nav>
  );
}

function ArticleCard({ article }: { article: LegalArticle }) {
  return (
    <article id={article.id} className="scroll-mt-4 rounded-xl border border-border bg-card p-4 target:ring-2 target:ring-primary [contain-intrinsic-size:auto_240px] [content-visibility:auto] sm:p-5">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 break-words text-ui-card font-semibold">{articleHeading(article)}</h3>
        {!article.embedded && <Badge variant="warning">Chưa xử lý xong</Badge>}
      </header>
      <p className="mt-3 whitespace-pre-wrap break-words text-ui leading-relaxed">{article.text || "Không có nội dung."}</p>
      {article.pieces.length > 1 && (
        <p className="mt-3 text-ui-meta text-muted-foreground">
          Lưu thành {article.pieces.length} đoạn để AI tìm: {article.pieces.map((piece) => piece.ref).join("; ")}.
        </p>
      )}
    </article>
  );
}

function ReaderBody({ data }: { data: LegalSourceText }) {
  const [search, setSearch] = useState("");
  const term = useDeferredValue(search);
  const articles = useMemo(() => buildLegalArticles(data.chunks), [data.chunks]);
  const shown = useMemo(() => matchLegalArticles(articles, term), [articles, term]);
  const groups = useMemo(() => groupLegalArticles(shown), [shown]);
  const searching = term.trim().length > 0;

  useEffect(() => {
    const target = decodeURIComponent(window.location.hash.slice(1));
    if (target) document.getElementById(target)?.scrollIntoView({ block: "start" });
  }, []);

  if (!data.chunks.length) {
    return (
      <>
        <ReaderSummary data={data} articleCount={0} />
        <section className="rounded-xl border border-border bg-card p-6 text-ui text-muted-foreground">
          Văn bản chưa có nội dung đã lưu. Nếu văn bản đang được xử lý, hãy quay lại sau ít phút.
        </section>
      </>
    );
  }

  return (
    <>
      <ReaderSummary data={data} articleCount={articles.filter((article) => article.key).length} />
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Tìm theo số điều (vd: 35, Điều 15a) hoặc từ khoá (vd: thử việc)"
          aria-label="Tìm trong văn bản"
          className="pl-9"
        />
      </div>
      {searching && (
        <p className="text-ui-meta text-muted-foreground" role="status">
          {shown.length ? `Tìm thấy ${shown.length} điều.` : "Không có điều nào khớp."}
        </p>
      )}
      <details className="rounded-xl border border-border bg-card p-3 lg:hidden">
        <summary className="flex cursor-pointer items-center gap-2 font-medium">
          <ListTree aria-hidden="true" className="size-4" />Mục lục
        </summary>
        <div className="mt-2 max-h-96 overflow-y-auto">
          <TableOfContents groups={groups} searching={searching} />
        </div>
      </details>
      <div className="grid gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <div className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto rounded-xl border border-border bg-card p-3">
            <p className="mb-2 flex items-center gap-2 px-2 font-medium">
              <ListTree aria-hidden="true" className="size-4" />Mục lục
            </p>
            <TableOfContents groups={groups} searching={searching} />
          </div>
        </aside>
        <div className="min-w-0 space-y-6">
          {groups.map((group) => (
            <section key={group.key} className="space-y-3">
              <h2 className="break-words text-ui-section font-semibold">{groupTitle(group)}</h2>
              {group.articles.map((article) => <ArticleCard key={article.id} article={article} />)}
            </section>
          ))}
        </div>
      </div>
    </>
  );
}

export function LegalSourceReader({ id }: { id: string }) {
  const query = useLegalSourceArticles(id);
  const data = query.data;
  return (
    <div className="space-y-5 text-card-foreground">
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="ghost" size="sm" className="h-11 sm:h-9">
          <Link href="/management/legal-sources"><ArrowLeft aria-hidden="true" />Kho dữ liệu pháp lý</Link>
        </Button>
        <Button asChild variant="ghost" size="sm" className="h-11 sm:h-9">
          <Link href={`/management/legal-sources/${id}`}>Chi tiết nguồn</Link>
        </Button>
      </div>
      <h1 className="break-words text-ui-title font-semibold">{data?.source.title || "Nội dung văn bản"}</h1>
      {query.isPending && (
        <div role="status" className="space-y-4 py-3">
          <p className="text-ui text-muted-foreground">Đang tải nội dung văn bản…</p>
          <div className="h-32 rounded-xl bg-muted motion-safe:animate-pulse" />
          <div className="h-64 rounded-xl bg-muted motion-safe:animate-pulse" />
        </div>
      )}
      {query.isError && (
        <section role="alert" className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-ui-card font-semibold">Không thể mở nội dung văn bản</h2>
          <p className="my-3 text-ui">{query.error.message || "Văn bản không tồn tại."}</p>
          <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>Thử lại</Button>
        </section>
      )}
      {data && <ReaderBody data={data} />}
    </div>
  );
}
