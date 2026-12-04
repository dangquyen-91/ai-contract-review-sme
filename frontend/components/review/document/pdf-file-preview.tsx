"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { locateTextRuns, type DocumentLocateTarget } from "@/lib/review/document-locate";

type PdfRun = { str: string; left: number; top: number; width: number; height: number };
type PdfPage = { width: number; height: number; runs: PdfRun[] };
type PdfjsModule = typeof import("pdfjs-dist");

let pdfjsLoader: Promise<PdfjsModule> | null = null;

function loadPdfjs() {
  pdfjsLoader ??= import("pdfjs-dist").then((pdfjs) => {
    if (!pdfjs.GlobalWorkerOptions.workerPort) {
      pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    }
    return pdfjs;
  }).catch((error: unknown) => {
    pdfjsLoader = null;
    throw error;
  });
  return pdfjsLoader;
}

async function readPages(pdf: PDFDocumentProxy) {
  const pages: PdfPage[] = [];
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const runs: PdfRun[] = [];
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const [, , , , x, y] = item.transform as number[];
      const [x1, y1] = viewport.convertToViewportPoint(x, y);
      const [x2, y2] = viewport.convertToViewportPoint(x + item.width, y + item.height);
      runs.push({
        str: item.str,
        left: (Math.min(x1, x2) / viewport.width) * 100,
        top: (Math.min(y1, y2) / viewport.height) * 100,
        width: (Math.abs(x2 - x1) / viewport.width) * 100,
        height: (Math.abs(y2 - y1) / viewport.height) * 100,
      });
    }
    pages.push({ width: viewport.width, height: viewport.height, runs });
  }
  return pages;
}

/**
 * Renders a PDF with pdf.js so a clause can be scrolled to and highlighted.
 * Text runs are only measured, never drawn: highlights sit over the canvas.
 */
export function PdfFilePreview({ blob, fileName, target, onFailed }: {
  blob: Blob;
  fileName?: string;
  target?: (DocumentLocateTarget & { requestId: number }) | null;
  onFailed: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{ blob: Blob; pdf: PDFDocumentProxy; pages: PdfPage[] } | null>(null);
  // A new file never shows the previous file's pages.
  const current = loaded?.blob === blob ? loaded : null;
  const pdf = current?.pdf ?? null;
  const pages = current?.pages ?? null;
  const failedRef = useRef(onFailed);
  useEffect(() => { failedRef.current = onFailed; }, [onFailed]);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => void) | undefined;
    (async () => {
      const pdfjs = await loadPdfjs();
      const data = new Uint8Array(await blob.arrayBuffer());
      if (cancelled) return;
      const task = pdfjs.getDocument({ data });
      destroy = () => { void task.destroy(); };
      const document = await task.promise;
      const read = await readPages(document);
      if (cancelled) return;
      setLoaded({ blob, pdf: document, pages: read });
    })().catch(() => {
      if (!cancelled) failedRef.current();
    });
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [blob]);

  const highlight = useMemo(() => {
    if (!pages || !target) return null;
    const runs = pages.flatMap((page, pageIndex) => page.runs.map((run, runIndex) => ({ pageIndex, runIndex, str: run.str })));
    const match = locateTextRuns(runs.map((run) => run.str), target);
    if (!match) return { found: false as const, requestId: target.requestId };
    const keys = new Set(runs.slice(match.first, match.last + 1).map((run) => `${run.pageIndex}:${run.runIndex}`));
    return { found: true as const, keys, requestId: target.requestId };
  }, [pages, target]);

  useEffect(() => {
    if (!highlight?.found) return;
    const frame = requestAnimationFrame(() => {
      const scroll = scrollRef.current;
      const marks = scroll ? Array.from(scroll.querySelectorAll<HTMLElement>("[data-pdf-highlight]")) : [];
      if (!scroll || marks.length === 0) return;
      const top = Math.min(...marks.map((mark) => mark.getBoundingClientRect().top));
      const bottom = Math.max(...marks.map((mark) => mark.getBoundingClientRect().bottom));
      const offset = top - scroll.getBoundingClientRect().top;
      const height = Math.min(bottom - top, scroll.clientHeight);
      scroll.scrollTo({ top: scroll.scrollTop + offset - (scroll.clientHeight - height) / 2, behavior: "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [highlight]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#eef1f5]">
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto overscroll-contain p-2">
        {!pages && <p role="status" className="m-4 text-ui text-[#607087]">Đang tải file gốc…</p>}
        {highlight && !highlight.found && (
          <p className="m-3 text-ui text-[#875c08]">Không tìm thấy vị trí điều khoản trong file gốc. Bạn có thể xem trong “Văn bản đầy đủ”.</p>
        )}
        {pdf && pages && (
          <div aria-label={fileName ?? "File hợp đồng gốc"} className="flex flex-col items-center gap-3">
            {pages.map((page, pageIndex) => (
              <PdfPageView
                key={pageIndex}
                pdf={pdf}
                pageNumber={pageIndex + 1}
                page={page}
                scrollRef={scrollRef}
                marks={highlight?.found ? page.runs.filter((_, runIndex) => highlight.keys.has(`${pageIndex}:${runIndex}`)) : []}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PdfPageView({ pdf, pageNumber, page, scrollRef, marks }: {
  pdf: PDFDocumentProxy;
  pageNumber: number;
  page: PdfPage;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  marks: PdfRun[];
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || visible) return;
    // Draw pages only when they come near the viewport so long contracts stay fast.
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setVisible(true);
    }, { root: scrollRef.current, rootMargin: "800px 0px" });
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, [scrollRef, visible]);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    if (!visible || !wrapper || !canvas) return;
    let cancelled = false;
    let cancelRender: (() => void) | undefined;
    (async () => {
      const pdfPage = await pdf.getPage(pageNumber);
      if (cancelled) return;
      const scale = (Math.max(wrapper.clientWidth, 1) * (window.devicePixelRatio || 1)) / page.width;
      const viewport = pdfPage.getViewport({ scale });
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const task = pdfPage.render({ canvas, viewport });
      cancelRender = () => task.cancel();
      await task.promise;
    })().catch(() => {
      // A page that fails to draw stays blank; the other pages still render.
    });
    return () => {
      cancelled = true;
      cancelRender?.();
    };
  }, [visible, pdf, pageNumber, page.width]);

  return (
    <div
      ref={wrapperRef}
      data-pdf-page={pageNumber}
      className="relative w-full bg-white shadow-[0_3px_18px_#17243d24]"
      style={{ aspectRatio: `${page.width} / ${page.height}`, maxWidth: `${Math.round(page.width * (96 / 72))}px` }}
    >
      <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 size-full" />
      {marks.map((mark, index) => (
        <span
          key={index}
          data-pdf-highlight=""
          aria-hidden="true"
          className="pointer-events-none absolute rounded-[2px] bg-[#fff0bf] mix-blend-multiply outline outline-2 outline-[#fff0bf]"
          style={{ left: `${mark.left}%`, top: `${mark.top}%`, width: `${mark.width}%`, height: `${mark.height}%` }}
        />
      ))}
    </div>
  );
}
