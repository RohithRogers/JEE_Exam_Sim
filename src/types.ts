export type Subject = "Mathematics" | "Physics" | "Chemistry" | "General";

export type QuestionType = "mcq" | "multi_mcq" | "numerical";

export type RenderMode = "text" | "image";

export interface Section {
  id: string;
  name: string;
  subject: Subject;
}

export interface Option {
  id: string;
  text: string;
  imageDataUrl?: string | null;
}

export interface Question {
  id: string;
  number: number;
  sectionId: string;
  type: QuestionType;
  stem: string;
  options: Option[];
  correctAnswer: string;
  imageDataUrl?: string;
  imageDataUrls?: string[];
  renderMode: RenderMode;
  marks: number;
  negativeMarks: number;
  sourcePage?: number;
}

export interface Exam {
  id: string;
  title: string;
  createdAt: string;
  durationSec: number;
  sections: Section[];
  questions: Question[];
  sourcePaperName?: string;
  answerKeyName?: string;
  warnings?: string[];
}

export type ResponseStatus =
  | "unvisited"
  | "visited"
  | "answered"
  | "marked"
  | "answered-marked";

export interface AttemptResponse {
  questionId: string;
  selectedOptionId: string | null;
  selectedOptionIds?: string[];
  numericalAnswer: string;
  marked: boolean;
  status: ResponseStatus;
  timeSpentSec: number;
  lastVisitedAt: number;
}

export interface Attempt {
  id: string;
  examId: string;
  examTitle: string;
  candidateName: string;
  startedAt: number;
  deadline: number;
  submittedAt?: number;
  currentQuestionId: string;
  responses: Record<string, AttemptResponse>;
}

export interface AppSettings {
  candidateName: string;
  aiBaseUrl: string;
  aiApiKey: string;
  aiModel: string;
  aiAutoExtract: boolean;
}

export interface QuestionScore {
  question: Question;
  response?: AttemptResponse;
  answered: boolean;
  correct: boolean;
  earned: number;
}

export interface SectionScore {
  section: Section;
  total: number;
  max: number;
  correct: number;
  wrong: number;
  unattempted: number;
}

export interface SubjectScore {
  subject: Subject;
  total: number;
  max: number;
  correct: number;
  wrong: number;
  unattempted: number;
  questionCount: number;
  totalTimeSec: number;
  avgTimeSec: number;
}

export interface ScoreResult {
  total: number;
  max: number;
  correct: number;
  wrong: number;
  unattempted: number;
  bySection: SectionScore[];
  bySubject: SubjectScore[];
  questions: QuestionScore[];
  timeTakenSec: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  candidateName: "",
  aiBaseUrl: "https://router.huggingface.co/v1",
  aiApiKey: "",
  aiModel: "Qwen/Qwen3-VL-8B-Instruct",
  aiAutoExtract: true,
};

export const DEFAULT_MARKS = 4;
export const DEFAULT_NEGATIVE = 1;
export const DEFAULT_DURATION_SEC = 3 * 60 * 60;
