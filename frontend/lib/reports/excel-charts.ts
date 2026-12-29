import JSZip from "jszip";
import type { Workbook, Worksheet } from "exceljs";

// ExcelJS cannot write charts. We write the workbook first, then add native
// DrawingML charts to the package, so the charts stay editable in Excel and
// read their numbers from the cells of the report.

export type ExcelChartSeries = {
  name: string;
  /** Cell holding the name, usually the table header; Excel keeps it in sync. */
  nameRef?: string;
  /** Range such as `'Xu hướng'!$B$6:$B$36`, see `excelRange`. */
  ref: string;
  /** Values shown before Excel recalculates the references. */
  cache: (number | null)[];
  color: string;
};
export type ExcelChart = {
  sheet: string;
  type: "line" | "column" | "stackedColumn" | "bar" | "stackedBar" | "doughnut";
  title: string;
  categories: { ref: string; cache: (string | number | null)[]; numFmt?: string };
  series: ExcelChartSeries[];
  /** Zero-based top-left cell and size in cells. */
  anchor: { col: number; row: number; cols: number; rows: number };
  valueFormat?: string;
  /** Slice colours for a doughnut, in category order. */
  pointColors?: string[];
  /** Print each value on its bar; use only with few categories. */
  dataLabels?: boolean;
};

const charts = new WeakMap<Workbook, ExcelChart[]>();

export function addExcelChart(workbook: Workbook, chart: ExcelChart) {
  if (!chart.series.length || !chart.categories.cache.length) return;
  const list = charts.get(workbook) ?? [];
  list.push(chart);
  charts.set(workbook, list);
}

export function excelCharts(workbook: Workbook) {
  return charts.get(workbook) ?? [];
}

/**
 * Lays charts out in a grid that starts at a zero-based cell, and sizes the
 * columns it covers so every chart gets the same width.
 */
export function excelChartGrid(
  sheet: Worksheet,
  start: { col: number; row: number },
  options: { perRow?: number; cols?: number; rows?: number } = {},
) {
  const perRow = options.perRow ?? 2;
  const cols = options.cols ?? 7;
  const rows = options.rows ?? 17;
  // `start.col` is the zero-based gap column before the charts; ExcelJS
  // columns are 1-based, so zero-based column c is getColumn(c + 1).
  sheet.getColumn(start.col + 1).width = 3;
  for (let index = 1; index <= perRow * (cols + 1); index++)
    sheet.getColumn(start.col + index + 1).width = index % (cols + 1) ? 11 : 3;
  return (position: number) => ({
    col: start.col + 1 + (position % perRow) * (cols + 1),
    row: start.row + Math.floor(position / perRow) * (rows + 2),
    cols,
    rows,
  });
}

export function excelColumn(index: number) {
  let name = "";
  for (let value = index; value > 0; value = Math.floor((value - 1) / 26))
    name = String.fromCharCode(65 + ((value - 1) % 26)) + name;
  return name;
}

/** Absolute reference to one column, rows `first..last` (1-based). */
export function excelRange(sheet: string, column: number, first: number, last: number) {
  const name = `'${sheet.replace(/'/g, "''")}'`;
  const letter = excelColumn(column);
  return `${name}!$${letter}$${first}:$${letter}$${last}`;
}

/** Absolute reference to one cell (1-based). */
export function excelCell(sheet: string, column: number, row: number) {
  return `'${sheet.replace(/'/g, "''")}'!$${excelColumn(column)}$${row}`;
}

/** Excel serial number of a date cell written as UTC midnight. */
export function excelSerial(value: Date) {
  return value.getTime() / 86400000 + 25569;
}

export async function excelWorkbookBytes(workbook: Workbook) {
  const bytes = await workbook.xlsx.writeBuffer();
  const list = excelCharts(workbook);
  if (!list.length) return new Uint8Array(bytes as ArrayBuffer);
  return injectExcelCharts(bytes as ArrayBuffer, list);
}

const ns = {
  rel: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  pkg: "http://schemas.openxmlformats.org/package/2006/relationships",
  chart: "http://schemas.openxmlformats.org/drawingml/2006/chart",
  main: "http://schemas.openxmlformats.org/drawingml/2006/main",
  drawing: "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing",
};

const escapeXml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const unescapeXml = (value: string) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
const hex = (color: string) => color.replace("#", "").toUpperCase();

function nextIndex(zip: JSZip, folder: string, prefix: string) {
  let max = 0;
  zip.folder(folder)?.forEach((path) => {
    const match = new RegExp(`^${prefix}(\\d+)\\.xml$`).exec(path);
    if (match) max = Math.max(max, Number(match[1]));
  });
  return max + 1;
}

function nextRelId(rels: string) {
  let max = 0;
  for (const match of rels.matchAll(/Id="rId(\d+)"/g)) max = Math.max(max, Number(match[1]));
  return `rId${max + 1}`;
}

function addRelationship(rels: string | null, id: string, type: string, target: string) {
  const entry = `<Relationship Id="${id}" Type="${ns.rel}/${type}" Target="${target}"/>`;
  if (!rels)
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="${ns.pkg}">${entry}</Relationships>`;
  return rels.replace("</Relationships>", `${entry}</Relationships>`);
}

async function sheetPaths(zip: JSZip) {
  const workbook = await zip.file("xl/workbook.xml")!.async("string");
  const rels = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  const targets = new Map<string, string>();
  for (const match of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /Id="([^"]+)"/.exec(match[0])?.[1];
    const target = /Target="([^"]+)"/.exec(match[0])?.[1];
    if (id && target) targets.set(id, target.replace(/^\/?(xl\/)?/, "xl/"));
  }
  const paths = new Map<string, string>();
  for (const match of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /name="([^"]*)"/.exec(match[0])?.[1];
    const id = /r:id="([^"]+)"/.exec(match[0])?.[1];
    if (name && id && targets.has(id)) paths.set(unescapeXml(name), targets.get(id)!);
  }
  return paths;
}

export async function injectExcelCharts(bytes: ArrayBuffer | Uint8Array, list: ExcelChart[]) {
  const zip = await JSZip.loadAsync(bytes);
  const paths = await sheetPaths(zip);
  let types = await zip.file("[Content_Types].xml")!.async("string");
  const bySheet = new Map<string, ExcelChart[]>();
  for (const chart of list) bySheet.set(chart.sheet, [...(bySheet.get(chart.sheet) ?? []), chart]);
  let chartIndex = nextIndex(zip, "xl/charts", "chart");
  let drawingIndex = nextIndex(zip, "xl/drawings", "drawing");
  for (const [sheet, sheetCharts] of bySheet) {
    const sheetPath = paths.get(sheet);
    if (!sheetPath) throw new Error(`Không tìm thấy trang tính ${sheet}.`);
    let sheetXml = await zip.file(sheetPath)!.async("string");
    if (sheetXml.includes("<drawing ")) throw new Error(`Trang tính ${sheet} đã có hình vẽ.`);
    const folder = sheetPath.slice(0, sheetPath.lastIndexOf("/"));
    const file = sheetPath.slice(sheetPath.lastIndexOf("/") + 1);
    const relsPath = `${folder}/_rels/${file}.rels`;
    const sheetRels = (await zip.file(relsPath)?.async("string")) ?? null;
    const drawingRel = nextRelId(sheetRels ?? "");
    const drawing = drawingIndex++;
    zip.file(relsPath, addRelationship(sheetRels, drawingRel, "drawing", `../drawings/drawing${drawing}.xml`));
    if (!/xmlns:r=/.test(sheetXml))
      sheetXml = sheetXml.replace("<worksheet ", `<worksheet xmlns:r="${ns.rel}" `);
    // CT_Worksheet order: drawing comes before legacyDrawing, tableParts and extLst.
    const tag = `<drawing r:id="${drawingRel}"/>`;
    const at = sheetXml.search(/<legacyDrawing\b|<legacyDrawingHF\b|<picture\b|<oleObjects\b|<controls\b|<webPublishItems\b|<tableParts\b|<extLst\b|<\/worksheet>/);
    sheetXml = sheetXml.slice(0, at) + tag + sheetXml.slice(at);
    zip.file(sheetPath, sheetXml);

    let drawingRels: string | null = null;
    const anchors = sheetCharts.map((chart, position) => {
      const index = chartIndex++;
      const relId = `rId${position + 1}`;
      drawingRels = addRelationship(drawingRels, relId, "chart", `../charts/chart${index}.xml`);
      zip.file(`xl/charts/chart${index}.xml`, chartXml(chart));
      types = types.replace(
        "</Types>",
        `<Override PartName="/xl/charts/chart${index}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>`,
      );
      return anchorXml(chart, relId, position + 2);
    });
    zip.file(
      `xl/drawings/drawing${drawing}.xml`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<xdr:wsDr xmlns:xdr="${ns.drawing}" xmlns:a="${ns.main}">${anchors.join("")}</xdr:wsDr>`,
    );
    zip.file(`xl/drawings/_rels/drawing${drawing}.xml.rels`, drawingRels!);
    types = types.replace(
      "</Types>",
      `<Override PartName="/xl/drawings/drawing${drawing}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/></Types>`,
    );
  }
  zip.file("[Content_Types].xml", types);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

function anchorXml(chart: ExcelChart, relId: string, id: number) {
  const { col, row, cols, rows } = chart.anchor;
  const point = (c: number, r: number) =>
    `<xdr:col>${c}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${r}</xdr:row><xdr:rowOff>0</xdr:rowOff>`;
  return (
    `<xdr:twoCellAnchor editAs="oneCell"><xdr:from>${point(col, row)}</xdr:from><xdr:to>${point(col + cols, row + rows)}</xdr:to>` +
    `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${id}" name="${escapeXml(chart.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>` +
    `<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="${ns.chart}">` +
    `<c:chart xmlns:c="${ns.chart}" xmlns:r="${ns.rel}" r:id="${relId}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`
  );
}

const font = (size: number, color: string, bold = false) =>
  `<a:defRPr sz="${size}" b="${bold ? 1 : 0}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:defRPr>`;
const textProps = (size: number, color: string, bold = false) =>
  `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${font(size, color, bold)}</a:pPr><a:endParaRPr lang="vi-VN"/></a:p></c:txPr>`;
const fill = (color: string) => `<a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill>`;
const line = (color: string, width = 9525) => `<a:ln w="${width}">${fill(color)}</a:ln>`;

function cache(values: (string | number | null)[], numeric: boolean, format = "General") {
  const points = values
    .map((value, index) =>
      value == null || value === "" ? "" : `<c:pt idx="${index}"><c:v>${escapeXml(String(value))}</c:v></c:pt>`,
    )
    .join("");
  return numeric
    ? `<c:numCache><c:formatCode>${escapeXml(format)}</c:formatCode><c:ptCount val="${values.length}"/>${points}</c:numCache>`
    : `<c:strCache><c:ptCount val="${values.length}"/>${points}</c:strCache>`;
}

function seriesXml(chart: ExcelChart, series: ExcelChartSeries, index: number) {
  const name = series.nameRef
    ? `<c:tx><c:strRef><c:f>${escapeXml(series.nameRef)}</c:f>${cache([series.name], false)}</c:strRef></c:tx>`
    : `<c:tx><c:v>${escapeXml(series.name)}</c:v></c:tx>`;
  const { categories } = chart;
  const cat = categories.numFmt
    ? `<c:cat><c:numRef><c:f>${escapeXml(categories.ref)}</c:f>${cache(categories.cache, true, categories.numFmt)}</c:numRef></c:cat>`
    : `<c:cat><c:strRef><c:f>${escapeXml(categories.ref)}</c:f>${cache(categories.cache, false)}</c:strRef></c:cat>`;
  const val = `<c:val><c:numRef><c:f>${escapeXml(series.ref)}</c:f>${cache(series.cache, true, chart.valueFormat ?? "General")}</c:numRef></c:val>`;
  const head = `<c:idx val="${index}"/><c:order val="${index}"/>${name}`;
  if (chart.type === "line")
    return (
      `<c:ser>${head}<c:spPr>${line(series.color, 28575)}</c:spPr>` +
      `<c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr>${fill(series.color)}${line("#FFFFFF")}</c:spPr></c:marker>` +
      `${cat}${val}<c:smooth val="0"/></c:ser>`
    );
  if (chart.type === "doughnut") {
    const colors = chart.pointColors ?? [];
    const points = categories.cache
      .map((_, point) =>
        colors[point]
          ? `<c:dPt><c:idx val="${point}"/><c:bubble3D val="0"/><c:spPr>${fill(colors[point])}${line("#FFFFFF", 19050)}</c:spPr></c:dPt>`
          : "",
      )
      .join("");
    const labels =
      `<c:dLbls><c:numFmt formatCode="0%;-0%;;" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${textProps(1000, "FFFFFF", true)}` +
      `<c:showLegendKey val="0"/><c:showVal val="0"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="1"/><c:showBubbleSize val="0"/><c:showLeaderLines val="0"/></c:dLbls>`;
    return `<c:ser>${head}${points}${labels}${cat}${val}</c:ser>`;
  }
  const labels =
    chart.dataLabels
      ? `<c:dLbls><c:numFmt formatCode="${escapeXml(chart.valueFormat ?? "#,##0")}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${textProps(900, "334155")}` +
        `<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
      : "";
  return `<c:ser>${head}<c:spPr>${fill(series.color)}</c:spPr><c:invertIfNegative val="0"/>${labels}${cat}${val}</c:ser>`;
}

// Small counts would get 0.5 steps that "#,##0" prints twice (0, 1, 1, 2...).
function majorUnit(chart: ExcelChart) {
  const stacked = chart.type === "stackedColumn" || chart.type === "stackedBar";
  const values = chart.categories.cache.map((_, index) =>
    chart.series.reduce(
      (total, series) => {
        const value = series.cache[index] ?? 0;
        return stacked ? total + value : Math.max(total, value);
      },
      0,
    ),
  );
  const integers = chart.series.every((series) =>
    series.cache.every((value) => value == null || Number.isInteger(value)),
  );
  return integers && Math.max(0, ...values) <= 8 ? `<c:majorUnit val="1"/>` : "";
}

function axesXml(chart: ExcelChart) {
  const horizontal = chart.type === "bar" || chart.type === "stackedBar";
  const gridline = `<c:majorGridlines><c:spPr>${line("#E2E8F0")}</c:spPr></c:majorGridlines>`;
  const catFormat = chart.categories.numFmt
    ? `<c:numFmt formatCode="${escapeXml(chart.categories.numFmt)}" sourceLinked="0"/>`
    : "";
  const catAx =
    `<c:catAx><c:axId val="500"/><c:scaling><c:orientation val="${horizontal ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/>` +
    `<c:axPos val="${horizontal ? "l" : "b"}"/>${catFormat}<c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>` +
    `<c:spPr>${line("#CBD5E1")}</c:spPr>${textProps(900, "475569")}<c:crossAx val="501"/><c:crosses val="autoZero"/>` +
    `<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`;
  const valAx =
    `<c:valAx><c:axId val="501"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="${horizontal ? 1 : 0}"/>` +
    `<c:axPos val="${horizontal ? "t" : "l"}"/>${horizontal ? "" : gridline}` +
    `<c:numFmt formatCode="${escapeXml(chart.valueFormat ?? "#,##0")}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/>` +
    `<c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${textProps(900, "64748B")}<c:crossAx val="500"/>` +
    `<c:crosses val="${horizontal ? "max" : "autoZero"}"/><c:crossBetween val="between"/>${majorUnit(chart)}</c:valAx>`;
  return catAx + valAx;
}

function plotXml(chart: ExcelChart) {
  const series = chart.series.map((item, index) => seriesXml(chart, item, index)).join("");
  const axes = `<c:axId val="500"/><c:axId val="501"/>`;
  switch (chart.type) {
    case "line":
      return `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}<c:marker val="1"/>${axes}</c:lineChart>${axesXml(chart)}`;
    case "doughnut":
      return `<c:doughnutChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>`;
    default: {
      const stacked = chart.type === "stackedColumn" || chart.type === "stackedBar";
      const direction = chart.type === "bar" || chart.type === "stackedBar" ? "bar" : "col";
      return (
        `<c:barChart><c:barDir val="${direction}"/><c:grouping val="${stacked ? "stacked" : "clustered"}"/><c:varyColors val="0"/>${series}` +
        `<c:gapWidth val="${stacked ? 60 : 80}"/>${stacked ? '<c:overlap val="100"/>' : '<c:overlap val="-10"/>'}${axes}</c:barChart>${axesXml(chart)}`
      );
    }
  }
}

export function chartXml(chart: ExcelChart) {
  const title =
    `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr>${font(1200, "172554", true)}</a:pPr>` +
    `<a:r><a:rPr lang="vi-VN" sz="1200" b="1"><a:solidFill><a:srgbClr val="172554"/></a:solidFill><a:latin typeface="Arial"/><a:cs typeface="Arial"/></a:rPr>` +
    `<a:t>${escapeXml(chart.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
  const legend =
    chart.series.length > 1 || chart.type === "doughnut"
      ? `<c:legend><c:legendPos val="${chart.type === "doughnut" ? "r" : "b"}"/><c:overlay val="0"/>${textProps(900, "334155")}</c:legend>`
      : "";
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n` +
    `<c:chartSpace xmlns:c="${ns.chart}" xmlns:a="${ns.main}" xmlns:r="${ns.rel}"><c:lang val="vi-VN"/><c:roundedCorners val="0"/>` +
    `<c:chart>${title}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plotXml(chart)}</c:plotArea>${legend}` +
    `<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>` +
    `<c:spPr>${fill("#FFFFFF")}${line("#DBE3EF")}</c:spPr>${textProps(900, "475569")}</c:chartSpace>`
  );
}
