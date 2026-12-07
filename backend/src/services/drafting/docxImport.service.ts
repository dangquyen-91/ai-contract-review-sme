import JSZip from 'jszip';
import { DOMParser } from '@xmldom/xmldom';
import { DRAFT_SNAPSHOT_PART, documentXmlHash } from './docx.service';
import type { StudioMark, StudioNode } from './studioDocument';

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;

/** The draft LawScan packed into a Word file it exported (see packageDocx). */
export interface DraftSnapshot {
  templateCode: string;
  document: unknown;
  input: Record<string, string>;
}

/** What a Word file holds: its blocks with their formatting, and the packed draft if it is unchanged. */
export interface DocxContent {
  blocks: StudioNode[];
  snapshot?: DraftSnapshot;
}

type Alignment = 'left' | 'center' | 'right' | 'justify';
type ListKind = { ordered: boolean; start: number };

function parseXml(xml: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Unsupported XML');
  return new DOMParser({
    errorHandler: () => {
      throw new Error('Invalid XML');
    },
  }).parseFromString(xml, 'application/xml');
}

function elements(node: Node | null | undefined, name?: string): Element[] {
  const result: Element[] = [];
  for (let child = node?.firstChild; child; child = child.nextSibling) {
    if (child.nodeType !== 1) continue;
    const element = child as Element;
    if (element.namespaceURI === W && (!name || element.localName === name)) result.push(element);
  }
  return result;
}
const first = (node: Node | null | undefined, name: string) => elements(node, name)[0];
const value = (element: Element | undefined) => element?.getAttributeNS(W, 'val') ?? null;
/** On/off properties such as <w:b/> are on unless their value says otherwise. */
const isOn = (element: Element | undefined) =>
  Boolean(element) && !['0', 'false', 'off', 'none'].includes(value(element!) ?? '');

function alignmentOf(properties: Element | undefined): Alignment | null {
  const alignment = value(first(properties, 'jc'));
  if (alignment === 'center') return 'center';
  if (alignment === 'right' || alignment === 'end') return 'right';
  if (alignment === 'both' || alignment === 'distribute') return 'justify';
  if (alignment === 'left' || alignment === 'start') return 'left';
  return null;
}

function marksOf(properties: Element | undefined): StudioMark[] {
  const marks: StudioMark[] = [];
  if (isOn(first(properties, 'b'))) marks.push({ type: 'bold' });
  if (isOn(first(properties, 'i'))) marks.push({ type: 'italic' });
  if (isOn(first(properties, 'u'))) marks.push({ type: 'underline' });
  if (isOn(first(properties, 'strike')) || isOn(first(properties, 'dstrike')))
    marks.push({ type: 'strike' });
  return marks;
}

const sameMarks = (a: StudioMark[] = [], b: StudioMark[] = []) =>
  a.length === b.length && a.every((mark, index) => mark.type === b[index].type);

/** Reads the runs of a paragraph, keeping bold, italic, underline, strike and line breaks. */
function readInlines(container: Element, out: StudioNode[], state: { pageBreak: boolean }) {
  const pushText = (text: string, marks: StudioMark[]) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last?.type === 'text' && sameMarks(last.marks, marks)) last.text += text;
    else out.push({ type: 'text', text, ...(marks.length ? { marks } : {}) });
  };
  for (const element of elements(container)) {
    if (element.localName === 'r') {
      const marks = marksOf(first(element, 'rPr'));
      for (const part of elements(element)) {
        if (part.localName === 't') pushText(part.textContent ?? '', marks);
        else if (part.localName === 'tab') pushText(' ', marks);
        else if (part.localName === 'noBreakHyphen') pushText('-', marks);
        else if (part.localName === 'cr') out.push({ type: 'hardBreak' });
        else if (part.localName === 'br') {
          if (value(part) === 'page') state.pageBreak = true;
          else out.push({ type: 'hardBreak' });
        }
      }
    } else if (['hyperlink', 'smartTag', 'ins', 'moveTo', 'fldSimple', 'customXml'].includes(element.localName!)) {
      readInlines(element, out, state);
    } else if (element.localName === 'sdt') {
      const content = first(element, 'sdtContent');
      if (content) readInlines(content, out, state);
    }
  }
}

/** Trims the paragraph's outer spaces and drops a trailing line break. */
function tidy(content: StudioNode[]) {
  while (content.length && content[content.length - 1].type === 'hardBreak') content.pop();
  while (content.length && content[0].type === 'hardBreak') content.shift();
  const head = content[0];
  if (head?.type === 'text') head.text = head.text!.replace(/^\s+/, '');
  const tail = content[content.length - 1];
  if (tail?.type === 'text') tail.text = tail.text!.replace(/\s+$/, '');
  return content.filter((node) => node.type !== 'text' || node.text);
}

const plainText = (node: StudioNode): string =>
  node.type === 'text' ? (node.text ?? '') : (node.content ?? []).map(plainText).join('');

function headingLevel(paragraph: Element, properties: Element | undefined, content: StudioNode[]) {
  const style = value(first(properties, 'pStyle')) ?? '';
  if (/^title$/i.test(style)) return 1;
  const styled = /^heading\s*([1-9])$/i.exec(style);
  if (styled) return Math.min(Number(styled[1]), 3);
  const outline = value(first(properties, 'outlineLvl'));
  if (outline !== null && Number(outline) < 3) return Number(outline) + 1;
  // LawScan's own export marks headings as bold paragraphs kept with the next one.
  const texts = content.filter((node) => node.type === 'text');
  if (first(properties, 'keepNext') && texts.length && texts.every((node) => node.marks?.some((mark) => mark.type === 'bold'))) {
    const size = Number(value(first(first(elements(paragraph, 'r')[0], 'rPr'), 'sz')) ?? 0);
    return size >= 32 ? 1 : 2;
  }
  return 0;
}

type Entry = { node: StudioNode; list?: { id: string; kind: ListKind } };

class DocxReader {
  constructor(private lists: Map<string, ListKind>) {}

  /** Block content of the body or of a table cell. Cells cannot hold headings, tables or page breaks. */
  blocks(container: Element, inCell = false): StudioNode[] {
    const entries: Entry[] = [];
    for (const element of elements(container)) {
      if (element.localName === 'p') entries.push(...this.paragraph(element, inCell));
      else if (element.localName === 'tbl')
        entries.push(...(inCell ? this.flatTable(element) : this.table(element)).map((node) => ({ node })));
      else if (element.localName === 'sdt') {
        const content = first(element, 'sdtContent');
        if (content) entries.push(...this.blocks(content, inCell).map((node) => ({ node })));
      }
    }
    const blocks: StudioNode[] = [];
    let open: { id: string; node: StudioNode } | null = null;
    for (const entry of entries) {
      if (!entry.list) {
        open = null;
        blocks.push(entry.node);
        continue;
      }
      if (!open || open.id !== entry.list.id) {
        const { ordered, start } = entry.list.kind;
        open = {
          id: entry.list.id,
          node: { type: ordered ? 'orderedList' : 'bulletList', ...(ordered ? { attrs: { start } } : {}), content: [] },
        };
        blocks.push(open.node);
      }
      open.node.content!.push({ type: 'listItem', content: [entry.node] });
    }
    return blocks;
  }

  private paragraph(element: Element, inCell: boolean): Entry[] {
    const properties = first(element, 'pPr');
    const state = { pageBreak: false };
    const content: StudioNode[] = [];
    readInlines(element, content, state);
    const inlines = tidy(content);
    const entries: Entry[] = [];
    if (!inCell && isOn(first(properties, 'pageBreakBefore'))) entries.push({ node: { type: 'pageBreak' } });
    const textAlign = alignmentOf(properties);
    const numbering = first(properties, 'numPr');
    const listId = value(first(numbering, 'numId'));
    const kind = listId && listId !== '0' ? this.lists.get(listId) : undefined;
    const level = inCell || kind ? 0 : headingLevel(element, properties, inlines);
    if (inlines.length || kind || inCell) {
      const node: StudioNode = level
        ? { type: 'heading', attrs: { level, textAlign }, content: inlines }
        : { type: 'paragraph', attrs: { textAlign }, content: inlines };
      entries.push(kind ? { node, list: { id: listId!, kind } } : { node });
    }
    if (!inCell && state.pageBreak) entries.push({ node: { type: 'pageBreak' } });
    return entries;
  }

  private cells(table: Element) {
    return elements(table, 'tr').map((row) => ({
      header: isOn(first(first(row, 'trPr'), 'tblHeader')),
      cells: elements(row, 'tc'),
    }));
  }

  /** A table the editor cannot show (merged cells, too large, uneven) becomes one line per row. */
  private flatTable(table: Element): StudioNode[] {
    return this.cells(table)
      .map(({ cells }) => cells.map((cell) => this.blocks(cell, true).map(plainText).join(' ').trim()).filter(Boolean).join(' | '))
      .filter(Boolean)
      .map((text) => ({ type: 'paragraph', attrs: { textAlign: null }, content: [{ type: 'text', text }] }));
  }

  private table(table: Element): StudioNode[] {
    const rows = this.cells(table);
    const columns = rows[0]?.cells.length ?? 0;
    const merged = rows.some(({ cells }) =>
      cells.some((cell) => {
        const properties = first(cell, 'tcPr');
        return Number(value(first(properties, 'gridSpan')) ?? 1) > 1 || first(properties, 'vMerge') || first(properties, 'hMerge');
      }),
    );
    if (!rows.length || merged || rows.length > 30 || !columns || columns > 8 || rows.some(({ cells }) => cells.length !== columns))
      return this.flatTable(table);
    const properties = first(table, 'tblPr');
    const borders = first(properties, 'tblBorders');
    const hidden = borders
      ? elements(borders).every((edge) => ['nil', 'none'].includes(value(edge) ?? ''))
      : !first(properties, 'tblStyle');
    return [
      {
        type: 'table',
        attrs: { layout: hidden ? 'signature' : 'normal' },
        content: rows.map(({ header, cells }) => ({
          type: 'tableRow',
          content: cells.map((cell) => {
            const content = this.blocks(cell, true);
            return {
              type: header ? 'tableHeader' : 'tableCell',
              content: content.length ? content : [{ type: 'paragraph', attrs: { textAlign: null }, content: [] }],
            };
          }),
        })),
      },
    ];
  }
}

/** Bullet or numbered, by numbering instance, from word/numbering.xml. */
function readLists(numberingXml: string | undefined) {
  const lists = new Map<string, ListKind>();
  if (!numberingXml) return lists;
  const root = parseXml(numberingXml).documentElement;
  const abstract = new Map<string, Element | undefined>();
  for (const definition of elements(root, 'abstractNum'))
    abstract.set(
      definition.getAttributeNS(W, 'abstractNumId') ?? '',
      elements(definition, 'lvl').find((level) => level.getAttributeNS(W, 'ilvl') === '0'),
    );
  for (const instance of elements(root, 'num')) {
    const level = abstract.get(value(first(instance, 'abstractNumId')) ?? '');
    const override = elements(instance, 'lvlOverride').find((item) => item.getAttributeNS(W, 'ilvl') === '0');
    const start = Number(value(first(override, 'startOverride')) ?? value(first(level, 'start')) ?? 1);
    lists.set(instance.getAttributeNS(W, 'numId') ?? '', {
      ordered: (value(first(level, 'numFmt')) ?? 'decimal') !== 'bullet',
      start: Number.isSafeInteger(start) && start > 0 ? start : 1,
    });
  }
  return lists;
}

async function readSnapshot(zip: JSZip, documentXml: string): Promise<DraftSnapshot | undefined> {
  const part = zip.file(DRAFT_SNAPSHOT_PART);
  if (!part) return undefined;
  const raw = await part.async('string');
  if (raw.length > MAX_SNAPSHOT_BYTES) return undefined;
  const snapshot = JSON.parse(raw) as Partial<DraftSnapshot> & { documentHash?: unknown };
  if (snapshot.documentHash !== documentXmlHash(documentXml)) return undefined;
  if (typeof snapshot.templateCode !== 'string' || !snapshot.document || typeof snapshot.document !== 'object') return undefined;
  const input = snapshot.input && typeof snapshot.input === 'object' && !Array.isArray(snapshot.input) ? snapshot.input : {};
  return {
    templateCode: snapshot.templateCode,
    document: snapshot.document,
    input: Object.fromEntries(Object.entries(input).filter(([, item]) => typeof item === 'string')) as Record<string, string>,
  };
}

/**
 * Reads the blocks of a Word file with their alignment, character formatting, headings, lists and
 * tables, and the draft LawScan packed into it. Returns null when the file cannot be read this way,
 * so the caller falls back to its plain text.
 */
export async function readDocxContent(buffer: Buffer): Promise<DocxContent | null> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const documentXml = await zip.file('word/document.xml')?.async('string');
    if (!documentXml) return null;
    const body = first(parseXml(documentXml).documentElement, 'body');
    if (!body) return null;
    const lists = readLists(await zip.file('word/numbering.xml')?.async('string'));
    const blocks = new DocxReader(lists).blocks(body);
    const snapshot = await readSnapshot(zip, documentXml).catch(() => undefined);
    return { blocks, ...(snapshot ? { snapshot } : {}) };
  } catch {
    return null;
  }
}
