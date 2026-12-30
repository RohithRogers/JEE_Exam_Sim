import { invoke } from "@tauri-apps/api/core";
import type { AppSettings, Attempt, Exam } from "../types";
import { DEFAULT_SETTINGS } from "../types";

const LS_PREFIX = "jee-simulator.v1.";

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function tauriRead(name: string): Promise<string | null> {
  try {
    return await invoke<string | null>("read_data_file", { name });
  } catch (error) {
    console.warn("Tauri read failed", error);
    return null;
  }
}

async function tauriWrite(name: string, contents: string): Promise<void> {
  await invoke("write_data_file", { name, contents });
}

async function tauriList(): Promise<string[]> {
  try {
    return await invoke<string[]>("list_data_files");
  } catch (error) {
    console.warn("Tauri list failed", error);
    return [];
  }
}

async function tauriDelete(name: string): Promise<void> {
  await invoke("delete_data_file", { name });
}

function lsGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function lsSet(key: string, value: unknown): void {
  localStorage.setItem(LS_PREFIX + key, JSON.stringify(value));
}

function lsKeys(prefix: string): string[] {
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(LS_PREFIX + prefix)) {
      keys.push(key.slice((LS_PREFIX + prefix).length));
    }
  }
  return keys;
}

export async function getDataDirLabel(): Promise<string> {
  if (!isTauri()) return "Browser storage (development only)";
  try {
    return await invoke<string>("data_dir");
  } catch {
    return "Application data folder";
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const stored = isTauri()
    ? await tauriRead("settings.json")
    : JSON.stringify(lsGet<AppSettings>("settings"));
  if (!stored) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(stored) as Partial<AppSettings>;
    if (parsed.aiAutoExtract === undefined) parsed.aiAutoExtract = DEFAULT_SETTINGS.aiAutoExtract;
    // Migrate the old unused default to the Hugging Face router. Existing custom
    // providers and keys are left untouched.
    if (
      parsed.aiBaseUrl === "https://api.openai.com/v1" &&
      parsed.aiModel === "gpt-4o-mini" &&
      !parsed.aiApiKey
    ) {
      parsed.aiBaseUrl = DEFAULT_SETTINGS.aiBaseUrl;
      parsed.aiModel = DEFAULT_SETTINGS.aiModel;
    }
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const contents = JSON.stringify(settings, null, 2);
  if (isTauri()) {
    await tauriWrite("settings.json", contents);
  } else {
    lsSet("settings", settings);
  }
}

export async function saveExam(exam: Exam): Promise<void> {
  const contents = JSON.stringify(exam);
  if (isTauri()) {
    await tauriWrite(`exam-${exam.id}.json`, contents);
  } else {
    try {
      lsSet(`exam.${exam.id}`, exam);
    } catch (error) {
      console.warn("Could not save exam to browser storage", error);
      throw new Error(
        "Browser storage is full. The desktop build stores papers in a normal folder and does not have this limit.",
      );
    }
  }
}

export async function loadExam(examId: string): Promise<Exam | null> {
  if (isTauri()) {
    const raw = await tauriRead(`exam-${examId}.json`);
    return raw ? (JSON.parse(raw) as Exam) : null;
  }
  return lsGet<Exam>(`exam.${examId}`);
}

export async function listExams(): Promise<Exam[]> {
  if (isTauri()) {
    const files = await tauriList();
    const exams: Exam[] = [];
    for (const file of files) {
      if (!file.startsWith("exam-") || !file.endsWith(".json")) continue;
      const raw = await tauriRead(file);
      if (!raw) continue;
      try {
        exams.push(JSON.parse(raw) as Exam);
      } catch {
        console.warn("Skipping unreadable exam", file);
      }
    }
    return exams.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return lsKeys("exam.")
    .map((id) => lsGet<Exam>(`exam.${id}`))
    .filter((exam): exam is Exam => Boolean(exam))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function deleteExam(examId: string): Promise<void> {
  if (isTauri()) {
    await tauriDelete(`exam-${examId}.json`);
  } else {
    localStorage.removeItem(LS_PREFIX + `exam.${examId}`);
  }
}

export async function saveAttempt(attempt: Attempt): Promise<void> {
  const contents = JSON.stringify(attempt);
  if (isTauri()) {
    await tauriWrite(`attempt-${attempt.id}.json`, contents);
  } else {
    try {
      lsSet(`attempt.${attempt.id}`, attempt);
    } catch (error) {
      console.warn("Could not save attempt to browser storage", error);
      throw new Error("Browser storage is full; the attempt could not be saved.");
    }
  }
}

export async function loadAttempt(attemptId: string): Promise<Attempt | null> {
  if (isTauri()) {
    const raw = await tauriRead(`attempt-${attemptId}.json`);
    return raw ? (JSON.parse(raw) as Attempt) : null;
  }
  return lsGet<Attempt>(`attempt.${attemptId}`);
}

export async function listAttempts(): Promise<Attempt[]> {
  if (isTauri()) {
    const files = await tauriList();
    const attempts: Attempt[] = [];
    for (const file of files) {
      if (!file.startsWith("attempt-") || !file.endsWith(".json")) continue;
      const raw = await tauriRead(file);
      if (!raw) continue;
      try {
        attempts.push(JSON.parse(raw) as Attempt);
      } catch {
        console.warn("Skipping unreadable attempt", file);
      }
    }
    return attempts.sort((a, b) => b.startedAt - a.startedAt);
  }

  return lsKeys("attempt.")
    .map((id) => lsGet<Attempt>(`attempt.${id}`))
    .filter((attempt): attempt is Attempt => Boolean(attempt))
    .sort((a, b) => b.startedAt - a.startedAt);
}

export async function deleteAttempt(attemptId: string): Promise<void> {
  if (isTauri()) {
    await tauriDelete(`attempt-${attemptId}.json`);
  } else {
    localStorage.removeItem(LS_PREFIX + `attempt.${attemptId}`);
  }
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}
