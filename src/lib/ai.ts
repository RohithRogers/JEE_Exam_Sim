import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { jsonrepair } from "jsonrepair";
import type { AppSettings, Option, Question, QuestionType, Subject } from "../types";
import type { PdfPage } from "./pdf";
import { isTauri } from "./storage";

export interface AiExtractedQuestion {
  number: number;
  subject: Subject;
  section: string;
  type: QuestionType;
  stem: string;
  options: Option[];
  correctAnswer: string;
  marks: number;
  negativeMarks: number;
  confidence: number;
}

export interface AiPageResult {
  paperTitle?: string;
  durationMinutes?: number;
  questions: AiExtractedQuestion[];
}

export interface AiAnswer {
  number: number;
  subject: Subject | null;
  value: string;
}

interface AiQuestion {
  number?: number | string;
  subject?: string;
  section?: string;
  type?: string;
  stem?: string;
  options?: unknown;
  correctAnswer?: string | number | null;
  marks?: number | string;
  negativeMarks?: number | string;
  confidence?: number;
}

const OPTION_IDS = ["A", "B", "C", "D", "E", "F"];

function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, "").replace(/```/g, "").trim();
  const objectStart = cleaned.indexOf("{");
  const arrayStart = cleaned.indexOf("[");
  let start = -1;
  if (objectStart < 0) start = arrayStart;
  else if (arrayStart < 0) start = objectStart;
  else start = Math.min(objectStart, arrayStart);
  if (start < 0) throw new Error("The AI response did not contain JSON.");
  const endChar = cleaned[start] === "[" ? "]" : "}";
  const end = cleaned.lastIndexOf(endChar);
  if (end <= start) throw new Error("The AI response contained incomplete JSON.");
  const candidate = cleaned.slice(start, end + 1);
  try {
    return JSON.parse(candidate);
  } catch (error) {
    try {
      return JSON.parse(jsonrepair(candidate));
    } catch {
      throw new Error(`The AI returned invalid JSON. ${error instanceof Error ? error.message : ""}`.trim());
    }
  }
}

function normaliseSubject(value: unknown, fallback: Subject = "General"): Subject {
  const text = String(value ?? "").toLowerCase();
  if (/math/.test(text)) return "Mathematics";
  if (/phys/.test(text)) return "Physics";
  if (/chem/.test(text)) return "Chemistry";
  return fallback;
}

function sectionLabel(subject: Subject, section: unknown): string {
  const text = String(section ?? "").trim();
  if (!text) return subject === "General" ? "General" : subject;
  if (/math|phys|chem/i.test(text)) return text;
  if (subject === "General") return text;
  return `${subject} ${/^section\b/i.test(text) ? text : `Section ${text}`}`.trim();
}

function asOptions(value: unknown): Option[] {
  const options: Option[] = [];
  if (Array.isArray(value)) {
    value.slice(0, 6).forEach((entry, index) => {
      let text = "";
      let id = OPTION_IDS[index];
      if (typeof entry === "string") {
        text = entry;
      } else if (entry && typeof entry === "object") {
        const object = entry as Record<string, unknown>;
        text = String(object.text ?? object.value ?? object.content ?? "");
        if (typeof object.id === "string" && object.id.trim()) id = object.id.trim().toUpperCase();
        if (typeof object.label === "string" && object.label.trim()) id = object.label.trim().toUpperCase();
      }
      if (text.trim()) options.push({ id, text: text.trim() });
    });
    return options;
  }
  if (value && typeof value === "object") {
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
      const id = key.trim().toUpperCase();
      const text = String(raw ?? "").trim();
      if (OPTION_IDS.includes(id) && text) options.push({ id, text });
    }
  }
  return options;
}

function normaliseMcqAnswer(value: string | number | null | undefined, options: Option[]): string {
  if (value === null || value === undefined) return "";
  const raw = String(value).trim();
  if (!raw) return "";
  if (/^[A-F]$/i.test(raw)) return raw.toUpperCase();
  if (/^[1-6]$/.test(raw)) return OPTION_IDS[Number(raw) - 1] ?? raw;
  const byText = options.find((option) => option.text.trim().toLowerCase() === raw.toLowerCase());
  if (byText) return byText.id;
  const embedded = raw.match(/\b([A-F])\b/i);
  return embedded ? embedded[1].toUpperCase() : raw;
}

function asNumber(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalisePage(result: unknown): AiPageResult {
  const container = result && typeof result === "object" && !Array.isArray(result)
    ? (result as Record<string, unknown>)
    : null;
  const rawQuestions = Array.isArray(result)
    ? result
    : Array.isArray(container?.questions)
      ? container.questions
      : [];

  const questions: AiExtractedQuestion[] = [];
  const seen = new Set<string>();

  rawQuestions.forEach((entry, index) => {
    if (!entry || typeof entry !== "object") return;
    const raw = entry as AiQuestion;
    const number = Math.trunc(asNumber(raw.number, index + 1));
    if (!Number.isFinite(number) || number < 1 || number > 300) return;
    const options = asOptions(raw.options);
    const subject = normaliseSubject(raw.subject ?? raw.section);
    const section = sectionLabel(subject, raw.section ?? raw.subject);
    const type: QuestionType =
      raw.type === "numerical" || raw.type === "integer"
        ? "numerical"
        : raw.type === "mcq"
          ? "mcq"
          : options.length >= 2
            ? "mcq"
            : "numerical";
    const stem = typeof raw.stem === "string" ? raw.stem.trim() : "";
    if (!stem && options.length === 0) return;
    const correctAnswer =
      type === "mcq"
        ? normaliseMcqAnswer(raw.correctAnswer, options)
        : raw.correctAnswer === null || raw.correctAnswer === undefined
          ? ""
          : String(raw.correctAnswer).trim();
    const key = `${section.toLowerCase()}::${number}`;
    if (seen.has(key)) return;
    seen.add(key);
    questions.push({
      number,
      subject,
      section,
      type,
      stem,
      options: type === "mcq" ? options : [],
      correctAnswer,
      marks: Math.max(0, asNumber(raw.marks, 4)),
      negativeMarks: Math.max(0, asNumber(raw.negativeMarks, 1)),
      confidence: Math.min(1, Math.max(0, asNumber(raw.confidence, 0.7))),
    });
  });

  questions.sort((a, b) => a.number - b.number);
  return {
    paperTitle: typeof container?.paperTitle === "string" ? container.paperTitle.trim() : undefined,
    durationMinutes:
      container?.durationMinutes === undefined ? undefined : asNumber(container.durationMinutes, 0) || undefined,
    questions,
  };
}

function normaliseAnswers(result: unknown): AiAnswer[] {
  const container = result && typeof result === "object" && !Array.isArray(result)
    ? (result as Record<string, unknown>)
    : null;
  const rawAnswers = Array.isArray(result)
    ? result
    : Array.isArray(container?.answers)
      ? container.answers
      : [];

  const answers: AiAnswer[] = [];
  rawAnswers.forEach((entry, index) => {
    if (!entry || typeof entry !== "object") return;
    const raw = entry as Record<string, unknown>;
    const number = Math.trunc(asNumber(raw.number, index + 1));
    if (!Number.isFinite(number) || number < 1 || number > 300) return;
    const value = String(raw.answer ?? raw.value ?? "").trim();
    if (!value) return;
    answers.push({
      number,
      subject: raw.subject ? normaliseSubject(raw.subject) : null,
      value,
    });
  });
  return answers;
}

function responseText(payload: unknown): string {
  const data = payload as {
    choices?: { message?: { content?: string | { text?: string }[] } }[];
    error?: { message?: string } | string;
  };
  if (data.error) {
    const message = typeof data.error === "string" ? data.error : data.error.message;
    if (message) throw new Error(message);
  }
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => part.text ?? "").join("");
  return "";
}

async function callChat(
  settings: AppSettings,
  system: string,
  userContent: unknown[],
  maxTokens: number,
): Promise<string> {
  if (!settings.aiApiKey.trim()) {
    throw new Error("Add a Hugging Face token in Settings first.");
  }

  const baseUrl = settings.aiBaseUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(baseUrl)) {
    throw new Error("The AI base URL must start with http:// or https://.");
  }

  const body = {
    model: settings.aiModel.trim() || "Qwen/Qwen3-VL-8B-Instruct",
    temperature: 0,
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: system },
      { role: "user", content: userContent },
    ],
  };

  const fetchImpl = isTauri() ? tauriFetch : globalThis.fetch;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 180_000);
    try {
      const response = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${settings.aiApiKey.trim()}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        const text = await response.text().catch(() => "");
        const retryable = response.status === 429 || response.status >= 500;
        const message =
          response.status === 401 || response.status === 403
            ? "Hugging Face rejected the token. Create a token with Inference Providers permission."
            : response.status === 402
              ? "The Hugging Face account has no inference credits left for this model."
              : `Hugging Face request failed (${response.status}). ${text.slice(0, 300)}`;
        if (!retryable || attempt === 2) throw new Error(message);
        lastError = new Error(message);
      } else {
        const payload = await response.json();
        const text = responseText(payload);
        if (!text.trim()) throw new Error("Hugging Face returned an empty response.");
        return text;
      }
    } catch (error) {
      lastError = error;
      if (attempt === 2) break;
    } finally {
      window.clearTimeout(timer);
    }
    await new Promise((resolve) => window.setTimeout(resolve, 1200 * (attempt + 1)));
  }

  if (lastError instanceof Error) {
    if (lastError.name === "AbortError") {
      throw new Error("The Hugging Face request timed out. Try again or use a smaller/faster vision model.");
    }
    throw lastError;
  }
  throw new Error("The Hugging Face request failed.");
}

function pageTextForPrompt(page: PdfPage): string {
  const text = page.text.trim();
  if (!text) return "(None. The page is image-based; read the page image carefully.)";
  return text.slice(0, 18_000);
}

export async function aiExtractPage(
  page: PdfPage,
  settings: AppSettings,
  pageNumber: number,
  totalPages: number,
): Promise<AiPageResult> {
  const prompt = [
    `You are extracting every question from page ${pageNumber} of ${totalPages} of a JEE Main question paper.`,
    "The page image is the source of truth. The text layer below is only a hint; it may be empty or contain internal IDs.",
    "Return ONLY one valid JSON object. Do not use markdown. Use exactly this shape:",
    '{"paperTitle": null, "durationMinutes": null, "questions": [',
    '  {"number": 1, "subject": "Mathematics|Physics|Chemistry|General",',
    '   "section": "Mathematics Section A", "type": "mcq|numerical",',
    '   "stem": "full question text", "options": [{"id":"A","text":"..."},{"id":"B","text":"..."}],',
    '   "correctAnswer": null, "marks": 4, "negativeMarks": 1, "confidence": 0.0}',
    "]}",
    "Rules:",
    "- Include every question visible on this page, in left-column then right-column order.",
    "- Use the printed question number. Never invent a number.",
    "- Transcribe the question and all options exactly. Preserve units and scientific notation.",
    "- Put mathematical expressions in LaTeX between $...$.",
    "- For numerical questions, options must be [] and the stem must include the blank.",
    "- Set correctAnswer only if an answer is visibly printed on this page; otherwise null.",
    "- Ignore page headers, footers, instructions, section metadata, internal IDs, and question-paper cover metadata.",
    "- If no questions are visible, return {\"questions\": []}.",
    "TEXT LAYER:",
    '"""',
    pageTextForPrompt(page),
    '"""',
  ].join("\n");

  const content: unknown[] = [{ type: "text", text: prompt }];
  if (page.imageDataUrl) {
    content.push({ type: "image_url", image_url: { url: page.imageDataUrl, detail: "high" } });
  }

  const text = await callChat(
    settings,
    "You are a precise exam digitization engine. You read JEE Main question-paper pages and return structured JSON only.",
    content,
    6144,
  );
  const result = extractJson(text);
  return normalisePage(result);
}

export async function aiExtractAnswerPage(
  page: PdfPage,
  settings: AppSettings,
  pageNumber: number,
  totalPages: number,
): Promise<AiAnswer[]> {
  const prompt = [
    `You are extracting the answer key from page ${pageNumber} of ${totalPages}.`,
    "Read the page image and the text layer. Return ONLY one JSON object:",
    '{"answers":[{"number":1,"subject":"Mathematics|Physics|Chemistry|General or null","answer":"A"}]}',
    "Rules:",
    "- Include every answer visible on this page.",
    "- Use the printed question number.",
    "- For MCQ, answer must be the option letter A, B, C or D.",
    "- For numerical questions, answer must be the number exactly as printed.",
    "- Do not guess. If no answers are visible, return {\"answers\": []}.",
    "- Ignore headers and instructions.",
    "TEXT LAYER:",
    '"""',
    pageTextForPrompt(page),
    '"""',
  ].join("\n");

  const content: unknown[] = [{ type: "text", text: prompt }];
  if (page.imageDataUrl) {
    content.push({ type: "image_url", image_url: { url: page.imageDataUrl, detail: "high" } });
  }

  const text = await callChat(
    settings,
    "You are a precise exam answer-key digitization engine. Return structured JSON only.",
    content,
    4096,
  );
  return normaliseAnswers(extractJson(text));
}

/**
 * Re-read one source crop with the configured vision model. Used by the
 * optional "AI assist" button in the review screen.
 */
export async function aiExtractQuestion(
  imageDataUrl: string,
  settings: AppSettings,
  existing?: Question,
): Promise<Partial<Question>> {
  if (!imageDataUrl) {
    throw new Error("This question has no source image to send to the AI.");
  }

  const prompt = [
    "You are extracting one JEE Main question from an image crop of a question paper.",
    "The crop may contain a question, its options, and marks metadata.",
    'Return ONLY a JSON object, no markdown, with these keys:',
    '{"number": number, "subject": "Mathematics|Physics|Chemistry|General", "section": "A|B|",',
    '"type": "mcq|numerical", "stem": "question text", "options": ["A text","B text","C text","D text"],',
    '"correctAnswer": "A|B|C|D|numeric or null", "confidence": 0.0}',
    "Use plain text. Put mathematical expressions in LaTeX between $...$.",
    "Do not invent an answer if it is not visible. Set correctAnswer to null when unsure.",
    existing ? `The app currently has this text: ${existing.stem}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const text = await callChat(
    settings,
    "You convert exam page images into precise structured JSON. Preserve question wording, option labels, equations, and units.",
    [
      { type: "text", text: prompt },
      { type: "image_url", image_url: { url: imageDataUrl, detail: "high" } },
    ],
    2048,
  );

  const parsed = extractJson(text) as AiQuestion;
  const options = asOptions(parsed.options);
  const type =
    parsed.type === "numerical"
      ? "numerical"
      : parsed.type === "mcq"
        ? "mcq"
        : options.length >= 2
          ? "mcq"
          : "numerical";
  const correctAnswer =
    type === "mcq"
      ? normaliseMcqAnswer(parsed.correctAnswer, options)
      : parsed.correctAnswer === null || parsed.correctAnswer === undefined
        ? ""
        : String(parsed.correctAnswer).trim();

  return {
    stem: typeof parsed.stem === "string" ? parsed.stem.trim() : existing?.stem,
    options: options.length > 0 ? options : existing?.options,
    type,
    correctAnswer,
    renderMode: parsed.stem && parsed.stem.length > 5 ? "text" : existing?.renderMode ?? "image",
    number: typeof parsed.number === "number" ? parsed.number : existing?.number,
  };
}
