import type { Exam, Question, Subject } from "../types";

export interface AnswerPair {
  number: number;
  value: string;
  subjectHint: Subject | null;
}

function cleanValue(raw: string): string {
  return raw
    .replace(/[()[\]]/g, "")
    .replace(/[.,;:]+$/g, "")
    .trim()
    .toUpperCase();
}

function subjectFromLine(line: string): Subject | null {
  if (/\bphysics\b/i.test(line)) return "Physics";
  if (/\bchemistry\b/i.test(line)) return "Chemistry";
  if (/\bmathematics\b|\bmaths?\b/i.test(line)) return "Mathematics";
  return null;
}

function parsePairs(text: string): AnswerPair[] {
  const pairs: AnswerPair[] = [];
  let currentSubject: Subject | null = null;
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.replace(/[\u0000"']/g, "").trim();
    if (!line) continue;
    const subject = subjectFromLine(line);
    if (subject && line.length < 80) {
      currentSubject = subject;
      continue;
    }

    const table = line.match(
      /^\s*(?:Q(?:uestion)?\s*(?:No\.?|Number)?\s*[:\-]?\s*)?(\d{1,3})\s*[.):,\-]?\s*(?:\(?([A-Da-d])\)?|(\d+(?:\.\d+)?))\s*$/,
    );
    const spaced = line.match(/^\s*(\d{1,3})\s+(?:\(?([A-Da-d])\)?|(\d+(?:\.\d+)?))\s*$/);
    const labelled = line.match(
      /^\s*(?:Q(?:uestion)?\s*(?:No\.?|Number)?\s*[:\-]?\s*)(\d{1,3})\b.*?(?:Answer|Ans)\s*[:\-]?\s*(\(?[A-Da-d1-9][\)]?)/i,
    );

    const match = labelled || table || spaced;
    if (!match) continue;
    const number = Number(match[1]);
    if (!Number.isFinite(number) || number < 1 || number > 200) continue;
    const rawValue = match[2] ?? match[3];
    if (!rawValue) continue;
    pairs.push({ number, value: cleanValue(rawValue), subjectHint: currentSubject });
  }

  return pairs;
}

function normaliseAnswer(value: string, question: Question): string {
  if (question.type === "mcq") {
    if (/^[1-4]$/.test(value)) return ["A", "B", "C", "D"][Number(value) - 1];
    if (/^[A-D]$/.test(value)) return value;
    return value;
  }
  return value.replace(/[^0-9.+-]/g, "");
}

export interface AnswerKeyResult {
  questions: Question[];
  matched: number;
  warnings: string[];
}

export function applyAnswerPairs(
  pairs: AnswerPair[],
  exam: Exam,
  sourceName: string,
): AnswerKeyResult {
  const questions = exam.questions.map((question) => ({ ...question }));
  const warnings: string[] = [];
  if (pairs.length === 0) {
    warnings.push(
      `No answer-key entries could be read from ${sourceName}. You can fill answers manually in the review screen.`,
    );
    return { questions, matched: 0, warnings };
  }

  const used = new Set<string>();
  const sectionById = new Map(exam.sections.map((section) => [section.id, section]));

  for (const pair of pairs) {
    let candidates = questions.filter((question) => question.number === pair.number);
    if (pair.subjectHint) {
      const subjectCandidates = candidates.filter(
        (question) => sectionById.get(question.sectionId)?.subject === pair.subjectHint,
      );
      if (subjectCandidates.length > 0) candidates = subjectCandidates;
    }
    const available = candidates.filter((question) => !used.has(question.id));
    const target = available[0];
    if (!target) continue;
    target.correctAnswer = normaliseAnswer(pair.value, target);
    used.add(target.id);
  }

  const matched = questions.filter((question) => question.correctAnswer.trim().length > 0).length;
  if (matched < questions.length) {
    warnings.push(`${questions.length - matched} question(s) still need an answer.`);
  }
  if (matched === 0) {
    warnings.push("The answer key was found but did not map to any question numbers.");
  }

  const missingNumbers = questions
    .filter((question) => !question.correctAnswer.trim())
    .slice(0, 12)
    .map((question) => question.number);
  if (missingNumbers.length > 0) {
    warnings.push(
      `Missing answers for question numbers: ${missingNumbers.join(", ")}${
        questions.filter((q) => !q.correctAnswer.trim()).length > 12 ? "…" : ""
      }`,
    );
  }

  return { questions, matched, warnings };
}

export function applyAnswerKey(text: string, exam: Exam, sourceName: string): AnswerKeyResult {
  return applyAnswerPairs(parsePairs(text), exam, sourceName);
}
