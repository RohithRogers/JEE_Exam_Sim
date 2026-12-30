import type { Exam, Option, Question, Section, Subject } from "../types";
import { DEFAULT_DURATION_SEC, DEFAULT_MARKS, DEFAULT_NEGATIVE } from "../types";
import { extractPdf, splitPageLines, type PdfPage, type TextLine } from "./pdf";

interface Marker {
  number: number;
  line: TextLine;
}

interface Heading {
  y: number;
  section: Section;
}

interface ParseBlockResult {
  question: Question;
  imageDataUrl?: string;
}

function normaliseSubject(value: string): Subject {
  const lower = value.toLowerCase();
  if (lower.includes("physics")) return "Physics";
  if (lower.includes("chemistry")) return "Chemistry";
  if (lower.includes("mathematics") || lower.includes("maths") || lower.includes("math")) {
    return "Mathematics";
  }
  return "General";
}

function makeSection(subject: Subject, letter?: string): Section {
  const safeLetter = letter?.toUpperCase() === "B" ? "B" : letter?.toUpperCase() === "A" ? "A" : "";
  const id = `${subject.toLowerCase()}-${safeLetter ? safeLetter.toLowerCase() : "general"}`;
  return {
    id,
    name: safeLetter ? `${subject} Section ${safeLetter}` : subject,
    subject,
  };
}

function generalSection(): Section {
  return { id: "general", name: "General", subject: "General" };
}

function parseSectionHeading(text: string, fallbackSubject: Subject): Section | null {
  const trimmed = text.trim();
  const match = trimmed.match(/\b(Mathematics|Physics|Chemistry)\b(?:\s*[-:]?\s*Section\s*[-:]?\s*([AB]))?/i);
  if (match) {
    const hasSection = Boolean(match[2]);
    const exactSubject = /^(Mathematics|Physics|Chemistry)$/i.test(trimmed);
    if (!hasSection && !exactSubject && trimmed.length > 20) return null;
    const subject = normaliseSubject(match[1]);
    return makeSection(subject, match[2]);
  }
  const sectionOnly = trimmed.match(/^\s*Section\s*([AB])\s*$/i);
  if (sectionOnly && fallbackSubject !== "General") {
    return makeSection(fallbackSubject, sectionOnly[1]);
  }
  return null;
}

function isSectionHeadingLine(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 60) return false;
  return (
    /^(Mathematics|Physics|Chemistry)\b.*\bSection\s*[-:]?\s*[AB]\b/i.test(trimmed) ||
    /^Section\s*[-:]?\s*[AB]$/i.test(trimmed) ||
    /^(Mathematics|Physics|Chemistry)$/i.test(trimmed)
  );
}

function findHeadings(lines: TextLine[], fallbackSubject: Subject): Heading[] {
  const headings: Heading[] = [];
  for (const line of lines) {
    const section = parseSectionHeading(line.text, fallbackSubject);
    if (section) headings.push({ y: line.y, section });
  }
  return headings.sort((a, b) => b.y - a.y);
}

function headingForMarker(headings: Heading[], y: number): Section | null {
  let chosen: Section | null = null;
  for (const heading of headings) {
    if (heading.y >= y - 2) chosen = heading.section;
    else break;
  }
  return chosen;
}

function isMetadataLine(text: string): boolean {
  return /^\s*(?:(?:Question\s+Number|Question\s+Id|Question\s+Type|Question\s+Shuffling|Option\s+Shuffling|Display\s+Question|Correct\s+Marks|Wrong\s+Marks|Is\s+Question\s+Mandatory|Options|Response\s+Type|Evaluation\s+Required|Show\s+Word\s+Count|Answers\s+Type|Text\s+Areas|Possible\s+Answers)\b|Number\s*:)/i.test(
    text,
  );
}

function findMarkers(lines: TextLine[]): Marker[] {
  const markers: Marker[] = [];
  for (const line of lines) {
    const text = line.text.trim();
    const nta = text.match(/Question\s+Number\s*:\s*(\d{1,3})/i);
    const standard =
      text.match(/^(\d{1,3})[.)]\s+(?=\S)/) ||
      (text.length <= 5 ? text.match(/^(\d{1,3})[.)]\s*$/) : null);
    const match = nta || standard;
    if (!match) continue;
    const number = Number(match[1]);
    if (!Number.isFinite(number) || number < 1 || number > 200) continue;
    markers.push({ number, line });
  }
  return markers.sort((a, b) => b.line.y - a.line.y || a.line.x - b.line.x);
}

function extractInlineOptions(text: string): Option[] {
  const labels = ["A", "B", "C", "D"];
  const positions: { id: string; index: number; markerLength: number }[] = [];
  for (const label of labels) {
    const regex = new RegExp(`(?:^|\\s)[(]?${label}[).]\\s+`, "i");
    const match = regex.exec(text);
    if (match) {
      positions.push({
        id: label,
        index: match.index + match[0].length,
        markerLength: match[0].length,
      });
    }
  }
  if (positions.length < 2) return [];
  positions.sort((a, b) => a.index - b.index);
  const options: Option[] = [];
  for (let i = 0; i < positions.length; i++) {
    const current = positions[i];
    const next = positions[i + 1];
    const value = text.slice(current.index, next ? next.index - next.markerLength : undefined).trim();
    if (value) options.push({ id: current.id, text: value });
  }
  return options;
}

function removeMarkerPrefix(text: string): string {
  return text.replace(/^\d{1,3}[.)]\s*/, "").trim();
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = src;
  if (!image.complete) {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Could not load PDF page image"));
    });
  }
  return image;
}

async function cropQuestion(
  page: PdfPage,
  pageImage: HTMLImageElement | null,
  column: TextLine[],
  marker: Marker,
  nextMarker: Marker | undefined,
): Promise<string | undefined> {
  if (!pageImage || !page.imageDataUrl) return undefined;

  const markerTop = marker.line.y + marker.line.height + 8;
  const nextTop = nextMarker ? nextMarker.line.y + nextMarker.line.height + 6 : 8;
  const yTop = Math.min(page.height - 6, markerTop);
  const yBottom = Math.max(6, Math.min(yTop - 30, nextTop));
  if (yTop - yBottom < 30) return undefined;

  const columnLeft = Math.min(...column.map((line) => line.x));
  const columnRight = Math.max(...column.map((line) => line.x + line.width));
  const useColumn = columnRight - columnLeft < page.width * 0.78;
  const xLeft = useColumn ? Math.max(4, columnLeft - 10) : 6;
  const xRight = useColumn ? Math.min(page.width - 4, columnRight + 10) : page.width - 6;

  const sourceY = page.height - yTop;
  const sourceHeight = yTop - yBottom;
  const sourceWidth = xRight - xLeft;
  if (sourceWidth <= 10 || sourceHeight <= 10) return undefined;

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(sourceWidth));
  canvas.height = Math.max(1, Math.round(sourceHeight));
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(pageImage, xLeft, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.86);
}

function buildQuestion(
  marker: Marker,
  blockLines: TextLine[],
  page: PdfPage,
  section: Section,
  imageDataUrl: string | undefined,
): ParseBlockResult | null {
  const fullText = blockLines.map((line) => line.text).join("\n");
  const typeMatch = fullText.match(/Question\s+Type\s*:\s*([A-Za-z]+)/i);
  const metadataType = typeMatch?.[1]?.toLowerCase() ?? "";
  const isMcqFromMetadata = metadataType.includes("mcq") || metadataType.includes("multiple");
  const isNumericalFromMetadata =
    metadataType.includes("numerical") || metadataType.includes("integer") || metadataType.includes("sa");

  const marksMatch = fullText.match(/Correct\s+Marks\s*:\s*(\d+)/i);
  const wrongMatch = fullText.match(/Wrong\s+Marks\s*:\s*(\d+)/i);
  const marks = marksMatch ? Number(marksMatch[1]) : DEFAULT_MARKS;
  const negativeMarks = wrongMatch ? Number(wrongMatch[1]) : DEFAULT_NEGATIVE;

  const options: Option[] = [];
  const stemLines: string[] = [];
  let inOptions = false;
  let nextOptionIndex = 0;

  for (let index = 0; index < blockLines.length; index++) {
    const raw = blockLines[index].text.trim();
    if (!raw) continue;
    if (isSectionHeadingLine(raw)) {
      inOptions = false;
      continue;
    }
    if (isMetadataLine(raw)) {
      if (/^Options\s*:/i.test(raw)) inOptions = true;
      continue;
    }
    if (/^\s*Options\s*:/i.test(raw)) {
      inOptions = true;
      continue;
    }
    // NTA image-based papers expose internal option IDs instead of option text.
    // These IDs are not useful in the question stem or as answer options.
    if (/^\(?\d{6,}/.test(raw)) continue;

    const labelled =
      raw.match(/^\(?([A-Da-d])\)?[.)]\s*(.*)$/) ||
      (inOptions ? raw.match(/^\(?([1-4])\)?[.)]\s*(.*)$/) : null);
    if (labelled) {
      const id = labelled[1].toUpperCase();
      const normalised = /^[1-4]$/.test(id) ? ["A", "B", "C", "D"][Number(id) - 1] : id;
      const text = labelled[2]?.trim() ?? "";
      const existing = options.find((option) => option.id === normalised);
      if (existing) existing.text = `${existing.text} ${text}`.trim();
      else options.push({ id: normalised, text });
      nextOptionIndex = Math.max(nextOptionIndex, ["A", "B", "C", "D"].indexOf(normalised) + 1);
      inOptions = true;
      continue;
    }

    if (inOptions && !/^\(?\d{6,}/.test(raw)) {
      const nextId = ["A", "B", "C", "D"][nextOptionIndex];
      if (nextId) {
        options.push({ id: nextId, text: raw });
        nextOptionIndex++;
        continue;
      }
    }

    if (index === 0) {
      stemLines.push(removeMarkerPrefix(raw));
    } else {
      stemLines.push(raw);
    }
  }

  if (options.length === 0) {
    const inline = extractInlineOptions(fullText);
    for (const option of inline) options.push(option);
  }

  let type: Question["type"] = isNumericalFromMetadata ? "numerical" : isMcqFromMetadata ? "mcq" : options.length >= 2 ? "mcq" : "numerical";
  if (!isNumericalFromMetadata && !isMcqFromMetadata && options.length >= 2) type = "mcq";

  const stem = stemLines
    .join(" ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim();

  const usefulOptions = options.filter((option) => option.text.trim().length > 0);
  const stemIsInternalIds = /^\(?\d{6,}(?:[.\s]+\(?\d{6,})*[.\s]*$/.test(stem);
  const imageMode =
    Boolean(imageDataUrl) &&
    (stem.length < 8 || stemIsInternalIds || (type === "mcq" && usefulOptions.length === 0));
  if (type === "mcq") {
    for (const id of ["A", "B", "C", "D"]) {
      if (!options.some((option) => option.id === id)) options.push({ id, text: "" });
    }
    options.sort((a, b) => a.id.localeCompare(b.id));
  }

  if (stem.length === 0 && type === "numerical" && !imageDataUrl) return null;
  if (stem.length === 0 && type === "mcq" && usefulOptions.length === 0 && !imageDataUrl) return null;

  return {
    question: {
      id: `q-${section.id}-${marker.number}`,
      number: marker.number,
      sectionId: section.id,
      type,
      stem,
      options,
      correctAnswer: "",
      imageDataUrl,
      renderMode: imageMode ? "image" : "text",
      marks,
      negativeMarks,
      sourcePage: page.pageNumber,
    },
    imageDataUrl,
  };
}

export interface ParsePaperResult {
  exam: Exam;
  warnings: string[];
  pages: PdfPage[];
  totalPages: number;
  failedPages: number[];
}

export interface ParsePaperOptions {
  allowEmpty?: boolean;
}

export async function parsePaper(
  data: ArrayBuffer,
  fileName: string,
  onProgress?: (message: string, fraction?: number) => void,
  options: ParsePaperOptions = {},
): Promise<ParsePaperResult> {
  onProgress?.("Reading PDF pages", 0.05);
  const pdf = await extractPdf(data, (page, total) => {
    onProgress?.(`Rendering page ${page} of ${total}`, 0.05 + (page / total) * 0.7);
  });

  if (pdf.pages.length === 0) {
    throw new Error("The PDF could not be read. It may be damaged or password-protected.");
  }

  const firstPageText = pdf.pages[0]?.text ?? "";
  const paperName = firstPageText.match(/Question Paper Name\s*:\s*(.+)/i)?.[1]?.trim();
  const durationMatch = firstPageText.match(/Duration\s*:\s*(\d{1,4})/i);
  let durationSec = DEFAULT_DURATION_SEC;
  if (durationMatch) {
    const value = Number(durationMatch[1]);
    if (Number.isFinite(value) && value > 0) durationSec = value > 1000 ? value : value * 60;
  }
  durationSec = Math.max(60, Math.min(durationSec, 6 * 60 * 60));

  const title = paperName || fileName.replace(/\.pdf$/i, "") || "Imported JEE Paper";
  const sections = new Map<string, Section>();
  const questions: Question[] = [];
  const warnings: string[] = [];
  const usedQuestionIds = new Set<string>();
  let currentSection: Section = generalSection();
  let currentSubject: Subject = "General";

  for (const page of pdf.pages) {
    const pageImage = page.imageDataUrl ? await loadImage(page.imageDataUrl).catch(() => null) : null;
    const headings = findHeadings(page.lines, currentSubject);
    if (headings.length > 0) {
      currentSubject = headings[headings.length - 1].section.subject;
    }
    const columns = splitPageLines(page);

    for (const column of columns) {
      const markers = findMarkers(column);
      for (let index = 0; index < markers.length; index++) {
        const marker = markers[index];
        const nextMarker = markers[index + 1];
        const nextIndex = nextMarker ? column.findIndex((line) => line === nextMarker.line) : -1;
        const markerIndex = column.findIndex((line) => line === marker.line);
        const blockEnd = nextIndex >= 0 ? nextIndex : column.length;
        const blockLines = column.slice(Math.max(0, markerIndex), blockEnd);

        const heading = headingForMarker(headings, marker.line.y);
        const section = heading ?? currentSection;
        currentSection = section;
        currentSubject = section.subject;

        const imageDataUrl = await cropQuestion(page, pageImage, column, marker, nextMarker);
        const parsed = buildQuestion(marker, blockLines, page, section, imageDataUrl);
        if (!parsed) continue;
        if (usedQuestionIds.has(parsed.question.id)) continue;
        usedQuestionIds.add(parsed.question.id);
        sections.set(section.id, section);
        questions.push(parsed.question);
      }
    }
  }

  if (questions.length === 0 && !options.allowEmpty) {
    throw new Error(
      "No questions were detected automatically. This PDF may use images for the question text. Try a text-based PDF or enable Hugging Face AI extraction in Settings.",
    );
  }
  if (questions.length === 0) {
    warnings.push("The offline parser found no questions. AI extraction will be used.");
  }

  if (pdf.failedPages.length > 0) {
    warnings.push(
      `${pdf.failedPages.length} page(s) could not be read: ${pdf.failedPages.slice(0, 8).join(", ")}${pdf.failedPages.length > 8 ? "…" : ""}`,
    );
  }
  if (pdf.pages.length < pdf.totalPages) {
    warnings.push(`Only ${pdf.pages.length} of ${pdf.totalPages} PDF pages were readable.`);
  }

  const sectionOrder = new Map([...sections.values()].map((section, index) => [section.id, index]));
  questions.sort((a, b) => {
    const sectionA = sectionOrder.get(a.sectionId) ?? 0;
    const sectionB = sectionOrder.get(b.sectionId) ?? 0;
    return sectionA - sectionB || a.number - b.number;
  });

  const exam: Exam = {
    id: `exam-${crypto.randomUUID()}`,
    title,
    createdAt: new Date().toISOString(),
    durationSec,
    sections: [...sections.values()],
    questions,
    sourcePaperName: fileName,
    warnings,
  };

  onProgress?.("Paper parsed", 1);
  return {
    exam,
    warnings,
    pages: pdf.pages,
    totalPages: pdf.totalPages,
    failedPages: pdf.failedPages,
  };
}
