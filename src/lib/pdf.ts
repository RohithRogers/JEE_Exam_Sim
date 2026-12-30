import * as pdfjsLib from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export interface TextLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfPage {
  pageNumber: number;
  width: number;
  height: number;
  imageDataUrl: string;
  text: string;
  lines: TextLine[];
}

export interface PdfExtract {
  pages: PdfPage[];
  totalPages: number;
  failedPages: number[];
}

interface TextItemLike {
  str: string;
  transform: number[];
  width: number;
  height: number;
}

function isTextItem(item: unknown): item is TextItemLike {
  return Boolean(
    item &&
      typeof item === "object" &&
      "str" in item &&
      "transform" in item &&
      typeof (item as TextItemLike).str === "string",
  );
}

function buildLines(items: TextItemLike[], scale: number): TextLine[] {
  type Bucket = { y: number; items: { text: string; x: number; width: number; height: number }[] };
  const buckets: Bucket[] = [];

  for (const item of items) {
    const text = item.str.replace(/\u0000/g, "").trim();
    if (!text) continue;
    const x = item.transform[4] * scale;
    const y = item.transform[5] * scale;
    const width = Math.max(0, item.width * scale);
    const height = Math.max(1, Math.abs(item.height || item.transform[3] || 10) * scale);

    let bucket = buckets.find((candidate) => Math.abs(candidate.y - y) <= Math.max(2.5, height * 0.35));
    if (!bucket) {
      bucket = { y, items: [] };
      buckets.push(bucket);
    }
    bucket.items.push({ text, x, width, height });
  }

  const lines: TextLine[] = [];
  for (const bucket of buckets) {
    const parts = bucket.items.sort((a, b) => a.x - b.x);
    let text = "";
    let previousEnd = Number.NEGATIVE_INFINITY;
    let minX = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxHeight = 0;

    for (const part of parts) {
      if (text && part.x - previousEnd > 1.2) text += " ";
      text += part.text;
      previousEnd = part.x + part.width;
      minX = Math.min(minX, part.x);
      maxX = Math.max(maxX, part.x + part.width);
      maxHeight = Math.max(maxHeight, part.height);
    }

    if (!text.trim()) continue;
    lines.push({
      text: text.trim(),
      x: minX,
      y: bucket.y,
      width: Math.max(1, maxX - minX),
      height: maxHeight || 10,
    });
  }

  return lines.sort((a, b) => b.y - a.y || a.x - b.x);
}

function splitColumns(lines: TextLine[], pageWidth: number): TextLine[][] {
  if (lines.length < 10) return [lines];
  const mid = pageWidth / 2;
  const narrow = lines.filter((line) => line.width < pageWidth * 0.72);
  const left = narrow.filter((line) => line.x + line.width / 2 < mid * 0.95);
  const right = narrow.filter((line) => line.x + line.width / 2 > mid * 1.05);
  if (left.length < 5 || right.length < 5) return [lines];

  const spanning = lines.filter((line) => line.x < mid && line.x + line.width > mid);
  if (spanning.length > Math.max(4, lines.length * 0.2)) return [lines];

  const leftColumn = lines
    .filter((line) => line.x + line.width / 2 <= mid)
    .sort((a, b) => b.y - a.y || a.x - b.x);
  const rightColumn = lines
    .filter((line) => line.x + line.width / 2 > mid)
    .sort((a, b) => b.y - a.y || a.x - b.x);
  if (leftColumn.length < 3 || rightColumn.length < 3) return [lines];
  return [leftColumn, rightColumn];
}

export function splitPageLines(page: PdfPage): TextLine[][] {
  return splitColumns(page.lines, page.width);
}

export async function extractPdf(
  data: ArrayBuffer,
  onProgress?: (page: number, total: number) => void,
): Promise<PdfExtract> {
  const bytes = new Uint8Array(data.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    stopAtErrors: false,
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: false,
    verbosity: 0,
  });
  const pdfDocument = await loadingTask.promise;
  const pages: PdfPage[] = [];
  const failedPages: number[] = [];

  for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber++) {
    try {
      const page = await pdfDocument.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = 1.65;
      const viewport = page.getViewport({ scale });

      const canvas = window.document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const context = canvas.getContext("2d", { alpha: false });
      let imageDataUrl = "";

      if (context) {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, viewport }).promise;
        imageDataUrl = canvas.toDataURL("image/jpeg", 0.82);
      }

      const textContent = await page.getTextContent();
      const items = textContent.items.filter(isTextItem) as unknown as TextItemLike[];
      const lines = buildLines(items, viewport.width / baseViewport.width);
      pages.push({
        pageNumber,
        width: viewport.width,
        height: viewport.height,
        imageDataUrl,
        text: lines.map((line) => line.text).join("\n"),
        lines,
      });
      page.cleanup();
      onProgress?.(pageNumber, pdfDocument.numPages);
      await new Promise((resolve) => setTimeout(resolve, 0));
    } catch (error) {
      failedPages.push(pageNumber);
      console.warn(`Could not read PDF page ${pageNumber}`, error);
      onProgress?.(pageNumber, pdfDocument.numPages);
    }
  }

  return { pages, totalPages: pdfDocument.numPages, failedPages };
}

export async function extractPdfText(
  data: ArrayBuffer,
  onProgress?: (page: number, total: number) => void,
): Promise<string> {
  const bytes = new Uint8Array(data.slice(0));
  const loadingTask = pdfjsLib.getDocument({
    data: bytes,
    stopAtErrors: false,
    useWorkerFetch: false,
    isEvalSupported: false,
    disableFontFace: true,
    verbosity: 0,
  });
  const pdfDocument = await loadingTask.promise;
  const pageTexts: string[] = [];

  for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber++) {
    try {
      const page = await pdfDocument.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 1.65 });
      const textContent = await page.getTextContent();
      const items = textContent.items.filter(isTextItem) as unknown as TextItemLike[];
      const lines = buildLines(items, viewport.width / baseViewport.width);
      pageTexts.push(lines.map((line) => line.text).join("\n"));
      page.cleanup();
      onProgress?.(pageNumber, pdfDocument.numPages);
    } catch (error) {
      console.warn(`Could not read text from PDF page ${pageNumber}`, error);
    }
  }

  return pageTexts.join("\n\n");
}
