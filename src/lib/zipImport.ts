import type { Exam, Question, QuestionType, Section, Subject } from "../types";
import { DEFAULT_DURATION_SEC, DEFAULT_MARKS, DEFAULT_NEGATIVE } from "../types";
import { newId } from "./storage";

interface ZipPaperMeta {
  code?: string | null;
  title?: string | null;
  language?: string | null;
  duration_minutes?: number | null;
  max_marks?: number | null;
  total_questions?: number | null;
  marking?: {
    correct?: number | null;
    unattempted?: number | null;
    wrong?: number | null;
  } | null;
}

interface ZipOption {
  key: string;
  text?: string | null;
  image?: string | null;
}

interface ZipQuestion {
  question_number: number;
  subject?: string | null;
  section?: string | null;
  number_in_section?: number | null;
  type: QuestionType;
  question: string;
  images?: string[];
  options?: ZipOption[];
  marks?: number | null;
  negative_marks?: number | null;
}

interface ZipWarning {
  question_number: number;
  message: string;
}

interface ZipAnswer {
  question_number: number;
  answer: string | null;
}

interface ZipPayload {
  schema_version: string;
  paper?: ZipPaperMeta;
  questions: ZipQuestion[];
  warnings?: ZipWarning[];
  answers: ZipAnswer[];
}

function isSafeRelativePath(path: string): boolean {
  if (!path || path.startsWith("/") || path.startsWith("\\")) return false;
  if (/^[a-zA-Z]:/.test(path)) return false;
  const parts = path.replace(/\\/g, "/").split("/");
  return parts.every((part) => part !== ".." && part !== "");
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function imageMimeType(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".gif")) return "image/gif";
  return "image/png";
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("This environment does not support ZIP DEFLATE decompression.");
  }
  const decompressed = new Blob([new Uint8Array(data)])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));
  const buffer = await new Response(decompressed).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Zero-dependency ZIP reader supporting STORE (0) and DEFLATE (8).
 * Reads straight from memory without extracting to disk.
 */
export async function readZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder("utf-8");

  // Locate End of Central Directory (EOCD) signature: 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error("Invalid ZIP file: End of Central Directory record not found.");
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);

  const entries = new Map<string, Uint8Array>();
  let offset = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error("Invalid ZIP file: corrupted Central Directory header.");
    }
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const nameBytes = bytes.subarray(offset + 46, offset + 46 + nameLen);
    const name = decoder.decode(nameBytes).replace(/\\/g, "/");
    offset += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;
    if (!isSafeRelativePath(name)) {
      throw new Error(`Unsafe path inside ZIP archive: ${name}`);
    }

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Invalid ZIP file: corrupted local header for ${name}`);
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compressed = bytes.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      entries.set(name, compressed);
    } else if (method === 8) {
      entries.set(name, await inflateRaw(compressed));
    } else {
      throw new Error(`Unsupported ZIP compression method (${method}) for ${name}`);
    }
  }

  return entries;
}

function normalizeSubject(raw?: string | null): Subject {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower.startsWith("phys")) return "Physics";
  if (lower.startsWith("chem")) return "Chemistry";
  if (lower.startsWith("math")) return "Mathematics";
  return "General";
}

export async function parseQuestionZip(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<{ exam: Exam; warnings: string[] }> {
  const entries = await readZipEntries(buffer);
  const jsonBytes = entries.get("questions.json");
  if (!jsonBytes) {
    throw new Error("Missing questions.json at the root of the ZIP archive.");
  }

  let data: ZipPayload;
  try {
    data = JSON.parse(new TextDecoder("utf-8").decode(jsonBytes)) as ZipPayload;
  } catch (error) {
    throw new Error(
      `Could not parse questions.json: ${error instanceof Error ? error.message : "invalid JSON"}`,
    );
  }

  if (data.schema_version !== "1.0") {
    throw new Error(
      `Unsupported schema_version "${String(data.schema_version)}". Expected "1.0".`,
    );
  }

  if (!Array.isArray(data.questions) || !Array.isArray(data.answers)) {
    throw new Error("questions.json must contain 'questions' and 'answers' arrays.");
  }

  const answerMap = new Map<number, string | null>();
  for (const entry of data.answers) {
    if (answerMap.has(entry.question_number)) {
      throw new Error(`Duplicate answer entry for question ${entry.question_number}.`);
    }
    answerMap.set(entry.question_number, entry.answer ?? null);
  }

  const seenNumbers = new Set<number>();
  for (const q of data.questions) {
    if (seenNumbers.has(q.question_number)) {
      throw new Error(`Duplicate question_number ${q.question_number}.`);
    }
    seenNumbers.add(q.question_number);
    if (!answerMap.has(q.question_number)) {
      throw new Error(`Missing answer entry for question ${q.question_number}.`);
    }
  }

  const totalExpected = data.paper?.total_questions;
  if (totalExpected != null && totalExpected !== data.questions.length) {
    throw new Error(
      `Question count mismatch: paper states ${totalExpected}, found ${data.questions.length}.`,
    );
  }

  const loadDataUrl = (path: string): string => {
    if (!isSafeRelativePath(path)) {
      throw new Error(`Unsafe image path: ${path}`);
    }
    const imgBytes = entries.get(path);
    if (!imgBytes) {
      throw new Error(`Missing image in ZIP: ${path}`);
    }
    return `data:${imageMimeType(path)};base64,${bytesToBase64(imgBytes)}`;
  };

  const sectionMap = new Map<string, Section>();
  const marks = data.paper?.marking?.correct ?? DEFAULT_MARKS;
  const wrongRaw = data.paper?.marking?.wrong;
  const negativeMarks = wrongRaw != null ? Math.abs(wrongRaw) : DEFAULT_NEGATIVE;
  const sortedQuestions = [...data.questions].sort((a, b) => a.question_number - b.question_number);

  const questions: Question[] = sortedQuestions.map((q) => {
    const subjectName = (q.subject ?? "General").trim() || "General";
    const sectionLabel = (q.section ?? "").trim();
    const sectionId = sectionLabel
      ? `${subjectName.toLowerCase()}-${sectionLabel.toLowerCase()}`
      : subjectName.toLowerCase();
    const sectionName = sectionLabel ? `${subjectName} - Section ${sectionLabel}` : subjectName;

    if (!sectionMap.has(sectionId)) {
      sectionMap.set(sectionId, {
        id: sectionId,
        name: sectionName,
        subject: normalizeSubject(subjectName),
      });
    }

    const imageDataUrls = (q.images ?? []).map(loadDataUrl);
    const options = (q.options ?? []).map((opt) => ({
      id: opt.key,
      text: opt.text ?? "",
      imageDataUrl: opt.image ? loadDataUrl(opt.image) : null,
    }));

    const answer = answerMap.get(q.question_number);
    const qMarks = q.marks != null ? q.marks : marks;
    const qNegative = q.negative_marks != null ? Math.abs(q.negative_marks) : negativeMarks;
    return {
      id: `q-${q.question_number}`,
      number: q.question_number,
      sectionId,
      type: q.type,
      stem: q.question ?? "",
      options,
      correctAnswer: answer ?? "",
      imageDataUrl: imageDataUrls[0],
      imageDataUrls,
      renderMode: "text",
      marks: qMarks,
      negativeMarks: qNegative,
    };
  });

  const warnings: string[] = (data.warnings ?? []).map(
    (w) => `Q${w.question_number}: ${w.message}`,
  );
  const missingKeyCount = questions.filter((q) => !q.correctAnswer.trim()).length;
  if (missingKeyCount > 0) {
    warnings.push(`${missingKeyCount} question(s) have no answer key and will not be scored.`);
  }

  const durationMinutes = data.paper?.duration_minutes;
  const durationSec = durationMinutes && durationMinutes > 0 ? durationMinutes * 60 : DEFAULT_DURATION_SEC;

  const exam: Exam = {
    id: newId("exam"),
    title: data.paper?.title?.trim() || data.paper?.code?.trim() || fileName.replace(/\.zip$/i, ""),
    createdAt: new Date().toISOString(),
    durationSec,
    sections: [...sectionMap.values()],
    questions,
    sourcePaperName: fileName,
    answerKeyName: "questions.json",
    warnings,
  };

  return { exam, warnings };
}
