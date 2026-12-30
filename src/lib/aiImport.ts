import type { AppSettings, Exam, Option, Question, Section, Subject } from "../types";
import type { AnswerPair } from "./answerKey";
import { aiExtractAnswerPage, aiExtractPage, type AiAnswer } from "./ai";
import type { PdfPage } from "./pdf";

const AI_CONCURRENCY = 3;

function sectionFor(
  subject: Subject,
  label: string,
  existing: Section[],
): Section {
  const text = label.trim();
  const letter = text.match(/\bSection\s*[-:]?\s*([AB])\b/i)?.[1]?.toUpperCase();
  const byId = existing.find(
    (section) =>
      section.subject === subject &&
      (letter ? section.id.endsWith(`-${letter.toLowerCase()}`) : section.name.toLowerCase() === text.toLowerCase()),
  );
  if (byId) return byId;

  const id =
    subject === "General"
      ? "general"
      : letter
        ? `${subject.toLowerCase()}-${letter.toLowerCase()}`
        : `${subject.toLowerCase()}-general`;
  const name = subject === "General" ? "General" : letter ? `${subject} Section ${letter}` : text || subject;
  return { id, name, subject };
}

function fillOptions(options: Option[], type: Question["type"]): Option[] {
  if (type === "numerical") return [];
  const byId = new Map(options.map((option) => [option.id, option]));
  return ["A", "B", "C", "D"].map((id) => byId.get(id) ?? { id, text: "" });
}

function isCoverPage(page: PdfPage): boolean {
  const text = page.text.trim();
  if (!text) return false;
  const hasMarkers = /Question\s+Number\s*:|(?:^|\n)\s*\d{1,3}[.)]\s+/.test(text);
  if (hasMarkers) return false;
  return (
    /Question Paper Name|Subject Name|Group Number|Section Id|Section Number|Number of Questions/i.test(text) &&
    text.length > 120
  );
}

async function runPool<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function runner() {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runner));
  return results;
}

export interface AiImportResult {
  exam: Exam;
  warnings: string[];
  pagesRead: number;
  aiQuestions: number;
}

export async function extractExamWithAi(
  pages: PdfPage[],
  baseExam: Exam,
  settings: AppSettings,
  onProgress?: (message: string, fraction?: number) => void,
): Promise<AiImportResult> {
  const usablePages = pages.filter(
    (page) => !isCoverPage(page) && (page.imageDataUrl || page.text.trim()),
  );
  if (usablePages.length === 0) {
    return { exam: baseExam, warnings: ["No question pages were found for AI extraction."], pagesRead: 0, aiQuestions: 0 };
  }

  onProgress?.(`AI reading ${usablePages.length} page${usablePages.length === 1 ? "" : "s"}`, 0.6);
  let completed = 0;
  const warnings: string[] = [];
  const pageResults = await runPool(usablePages, AI_CONCURRENCY, async (page) => {
    try {
      const result = await aiExtractPage(page, settings, page.pageNumber, pages.length);
      return { page, result, error: null as Error | null };
    } catch (error) {
      return { page, result: null, error: error instanceof Error ? error : new Error("AI extraction failed") };
    } finally {
      completed++;
      onProgress?.(
        `AI read page ${completed} of ${usablePages.length}`,
        0.6 + (completed / usablePages.length) * 0.32,
      );
    }
  });

  const existingSections = [...baseExam.sections];
  const localByPage = new Map<number, Question[]>();
  for (const question of baseExam.questions) {
    if (question.sourcePage === undefined) continue;
    const list = localByPage.get(question.sourcePage) ?? [];
    list.push(question);
    localByPage.set(question.sourcePage, list);
  }

  const merged = new Map<string, Question>();
  const sectionsById = new Map(existingSections.map((section) => [section.id, section]));
  let aiQuestions = 0;
  let paperTitle = "";
  let durationMinutes = 0;

  for (const pageResult of pageResults) {
    const page = pageResult.page;
    const localQuestions = localByPage.get(page.pageNumber) ?? [];
    const aiPage = pageResult.result;
    if (pageResult.error) {
      warnings.push(`AI could not read page ${page.pageNumber}: ${pageResult.error.message}`);
      for (const question of localQuestions) merged.set(`${question.sectionId}::${question.number}`, question);
      continue;
    }
    if (!aiPage) {
      for (const question of localQuestions) merged.set(`${question.sectionId}::${question.number}`, question);
      continue;
    }

    if (!paperTitle && aiPage.paperTitle) paperTitle = aiPage.paperTitle;
    if (!durationMinutes && aiPage.durationMinutes) durationMinutes = aiPage.durationMinutes;

    const localByKey = new Map(localQuestions.map((question) => [`${question.sectionId}::${question.number}`, question]));
    const aiKeys = new Set<string>();

    for (const aiQuestion of aiPage.questions) {
      const section = sectionFor(aiQuestion.subject, aiQuestion.section, [...sectionsById.values()]);
      if (!sectionsById.has(section.id)) sectionsById.set(section.id, section);
      const key = `${section.id}::${aiQuestion.number}`;
      aiKeys.add(key);
      aiQuestions++;

      const local = localByKey.get(key);
      const stem = aiQuestion.stem.trim();
      const options = fillOptions(aiQuestion.options, aiQuestion.type);
      const imageDataUrl = local?.imageDataUrl;
      const renderMode: Question["renderMode"] = stem ? "text" : imageDataUrl ? "image" : "text";
      const question: Question = {
        id: `q-${section.id}-${aiQuestion.number}`,
        number: aiQuestion.number,
        sectionId: section.id,
        type: aiQuestion.type,
        stem: stem || local?.stem || "",
        options,
        correctAnswer: aiQuestion.correctAnswer || local?.correctAnswer || "",
        imageDataUrl: imageDataUrl || (stem ? undefined : page.imageDataUrl || undefined),
        renderMode,
        marks: aiQuestion.marks,
        negativeMarks: aiQuestion.negativeMarks,
        sourcePage: page.pageNumber,
      };
      if (!question.stem && question.options.every((option) => !option.text.trim()) && !question.imageDataUrl) {
        continue;
      }
      merged.set(key, question);
    }

    // Keep any local question that the AI did not return on this page. This
    // makes AI extraction fail-safe instead of silently dropping questions.
    for (const question of localQuestions) {
      const key = `${question.sectionId}::${question.number}`;
      if (!aiKeys.has(key)) merged.set(key, question);
    }

    if (aiPage.questions.length === 0 && localQuestions.length > 0) {
      warnings.push(`AI found no questions on page ${page.pageNumber}; kept the offline extraction for that page.`);
    }
  }

  // Keep local questions from pages that were never sent (for example cover/instruction pages).
  for (const question of baseExam.questions) {
    if (question.sourcePage === undefined || !usablePages.some((page) => page.pageNumber === question.sourcePage)) {
      merged.set(`${question.sectionId}::${question.number}`, question);
    }
  }

  const questions = [...merged.values()];
  if (questions.length === 0) {
    throw new Error(
      "AI extraction did not return any questions. Check the Hugging Face token and model in Settings, then try again.",
    );
  }

  // Keep only sections that still contain questions.
  const usedSectionIds = new Set(questions.map((question) => question.sectionId));
  const sections = [...sectionsById.values()]
    .filter((section) => usedSectionIds.has(section.id))
    .sort((a, b) => {
      const subjectOrder = { Mathematics: 0, Physics: 1, Chemistry: 2, General: 3 } as const;
      return subjectOrder[a.subject] - subjectOrder[b.subject] || a.name.localeCompare(b.name);
    });

  questions.sort((a, b) => {
    const sectionOrder = new Map(sections.map((section, index) => [section.id, index]));
    return (sectionOrder.get(a.sectionId) ?? 0) - (sectionOrder.get(b.sectionId) ?? 0) || a.number - b.number;
  });

  if (aiQuestions === 0) {
    warnings.push("AI returned no questions; the offline parser results were used.");
  }

  const exam: Exam = {
    ...baseExam,
    title: paperTitle || baseExam.title,
    durationSec: durationMinutes > 0 ? durationMinutes * 60 : baseExam.durationSec,
    sections,
    questions,
    warnings: [...new Set([...baseExam.warnings ?? [], ...warnings])],
  };

  onProgress?.("AI extraction complete", 0.95);
  return { exam, warnings, pagesRead: usablePages.length, aiQuestions };
}

export interface AiAnswerResult {
  pairs: AnswerPair[];
  warnings: string[];
  pagesRead: number;
}

export async function extractAnswersWithAi(
  pages: PdfPage[],
  settings: AppSettings,
  onProgress?: (message: string, fraction?: number) => void,
): Promise<AiAnswerResult> {
  const usablePages = pages.filter((page) => page.imageDataUrl || page.text.trim());
  if (usablePages.length === 0) return { pairs: [], warnings: ["The answer-key PDF has no readable pages."], pagesRead: 0 };

  onProgress?.(`AI reading answer key (${usablePages.length} page${usablePages.length === 1 ? "" : "s"})`, 0.1);
  let completed = 0;
  const warnings: string[] = [];
  const results = await runPool(usablePages, AI_CONCURRENCY, async (page) => {
    try {
      const answers = await aiExtractAnswerPage(page, settings, page.pageNumber, pages.length);
      return { page, answers, error: null as Error | null };
    } catch (error) {
      return { page, answers: [] as AiAnswer[], error: error instanceof Error ? error : new Error("AI answer-key extraction failed") };
    } finally {
      completed++;
      onProgress?.(`AI read answer-key page ${completed} of ${usablePages.length}`, 0.1 + (completed / usablePages.length) * 0.8);
    }
  });

  const pairs: AnswerPair[] = [];
  const seen = new Set<string>();
  for (const result of results) {
    if (result.error) {
      warnings.push(`AI could not read answer-key page ${result.page.pageNumber}: ${result.error.message}`);
      continue;
    }
    for (const answer of result.answers) {
      const key = `${answer.subject ?? "General"}::${answer.number}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({
        number: answer.number,
        value: answer.value,
        subjectHint: answer.subject,
      });
    }
  }

  if (pairs.length === 0) warnings.push("AI found no answers in the answer-key PDF.");
  return { pairs, warnings, pagesRead: usablePages.length };
}
