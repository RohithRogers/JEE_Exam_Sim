import { useEffect, useState } from "react";
import type { AppSettings, Attempt, Exam, ScoreResult } from "./types";
import { DEFAULT_SETTINGS } from "./types";
import {
  deleteAttempt,
  deleteExam,
  listAttempts,
  listExams,
  loadSettings,
  newId,
  saveAttempt,
  saveExam,
  saveSettings,
} from "./lib/storage";
import { scoreAttempt } from "./lib/scoring";
import { HomeScreen } from "./screens/HomeScreen";
import { ImportScreen } from "./screens/ImportScreen";
import { ReviewScreen } from "./screens/ReviewScreen";
import { ExamScreen } from "./screens/ExamScreen";
import { ResultScreen } from "./screens/ResultScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { InstructionsScreen } from "./screens/InstructionsScreen";
import { AnalyticsScreen } from "./screens/AnalyticsScreen";
import { OnlinePapersScreen } from "./screens/OnlinePapersScreen";
import "./styles.css";

type Screen =
  | { name: "home" }
  | { name: "import" }
  | { name: "online" }
  | { name: "instructions"; exam: Exam }
  | { name: "analytics" }
  | { name: "review"; exam: Exam }
  | { name: "exam"; exam: Exam; attempt: Attempt }
  | { name: "result"; exam: Exam; attempt: Attempt; score: ScoreResult }
  | { name: "settings" };

function createAttempt(exam: Exam, settings: AppSettings): Attempt {
  const now = Date.now();
  const first = exam.questions[0];
  const responses: Attempt["responses"] = {};
  for (const question of exam.questions) {
    responses[question.id] = {
      questionId: question.id,
      selectedOptionId: null,
      numericalAnswer: "",
      marked: false,
      status: "unvisited",
      timeSpentSec: 0,
      lastVisitedAt: now,
    };
  }
  if (first) {
    responses[first.id] = {
      ...responses[first.id],
      status: "visited",
      lastVisitedAt: now,
    };
  }
  return {
    id: newId("attempt"),
    examId: exam.id,
    examTitle: exam.title,
    candidateName: settings.candidateName,
    startedAt: now,
    deadline: now + exam.durationSec * 1000,
    currentQuestionId: first?.id ?? "",
    responses,
  };
}

export default function App() {
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [exams, setExams] = useState<Exam[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);

  async function refresh() {
    const [nextExams, nextAttempts] = await Promise.all([listExams(), listAttempts()]);
    setExams(nextExams);
    setAttempts(nextAttempts);
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([listExams(), listAttempts(), loadSettings()])
      .then(([nextExams, nextAttempts, nextSettings]) => {
        if (cancelled) return;
        setExams(nextExams);
        setAttempts(nextAttempts);
        setSettings(nextSettings);
        setReady(true);
      })
      .catch((error) => {
        console.error(error);
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSaveExam(exam: Exam) {
    await saveExam(exam);
    await refresh();
  }

  async function handleStartExam(exam: Exam) {
    const active = attempts.find(
      (attempt) =>
        attempt.examId === exam.id && !attempt.submittedAt && attempt.deadline > Date.now(),
    );
    if (active) {
      setScreen({ name: "exam", exam, attempt: active });
      return;
    }
    const attempt = createAttempt(exam, settings);
    await saveAttempt(attempt);
    setAttempts((previous) => [attempt, ...previous]);
    setScreen({ name: "exam", exam, attempt });
  }

  function handleResume(attempt: Attempt, exam: Exam) {
    setScreen({ name: "exam", exam, attempt });
  }

  function handleSubmitted(exam: Exam, attempt: Attempt) {
    const score = scoreAttempt(exam, attempt);
    setAttempts((previous) => {
      const exists = previous.some((item) => item.id === attempt.id);
      return exists
        ? previous.map((item) => (item.id === attempt.id ? attempt : item))
        : [attempt, ...previous];
    });
    setScreen({ name: "result", exam, attempt, score });
  }

  function handleResult(attempt: Attempt, exam: Exam) {
    setScreen({ name: "result", exam, attempt, score: scoreAttempt(exam, attempt) });
  }

  async function handleDeleteExam(exam: Exam) {
    if (!window.confirm(`Delete "${exam.title}" and its saved attempts?`)) return;
    await deleteExam(exam.id);
    const related = attempts.filter((attempt) => attempt.examId === exam.id);
    await Promise.all(related.map((attempt) => deleteAttempt(attempt.id)));
    if (screen.name === "review" && screen.exam.id === exam.id) setScreen({ name: "home" });
    await refresh();
  }

  async function handleDeleteAttempt(attempt: Attempt) {
    if (!window.confirm("Discard this attempt?")) return;
    await deleteAttempt(attempt.id);
    setAttempts((previous) => previous.filter((item) => item.id !== attempt.id));
  }

  async function handleSaveSettings(next: AppSettings) {
    setSettings(next);
    await saveSettings(next).catch((error) => console.warn("Could not save settings", error));
  }

  if (!ready) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <span>Loading JEE Main Simulator…</span>
      </div>
    );
  }

  if (screen.name === "import") {
    return (
      <ImportScreen
        settings={settings}
        onCancel={() => setScreen({ name: "home" })}
        onSettings={() => setScreen({ name: "settings" })}
        onImported={(exam) => {
          void handleSaveExam(exam);
          setScreen({ name: "instructions", exam });
        }}
      />
    );
  }

  if (screen.name === "online") {
    return (
      <OnlinePapersScreen
        onBack={() => setScreen({ name: "home" })}
        onDownloaded={(exam) => {
          void handleSaveExam(exam);
          setScreen({ name: "instructions", exam });
        }}
      />
    );
  }

  if (screen.name === "instructions") {
    return (
      <InstructionsScreen
        exam={screen.exam}
        onCancel={() => setScreen({ name: "home" })}
        onStart={(durationSec) => {
          const updated: Exam = { ...screen.exam, durationSec };
          void handleSaveExam(updated);
          void handleStartExam(updated);
        }}
      />
    );
  }

  if (screen.name === "analytics") {
    return (
      <AnalyticsScreen
        exams={exams}
        attempts={attempts}
        onBack={() => setScreen({ name: "home" })}
        onOpenResult={(attempt, exam) => handleResult(attempt, exam)}
      />
    );
  }

  if (screen.name === "review") {
    return (
      <ReviewScreen
        exam={screen.exam}
        settings={settings}
        onCancel={() => setScreen({ name: "home" })}
        onSettings={() => setScreen({ name: "settings" })}
        onSave={(exam) => {
          void handleSaveExam(exam);
        }}
        onStart={(exam) => {
          void handleSaveExam(exam);
          void handleStartExam(exam);
        }}
      />
    );
  }

  if (screen.name === "exam") {
    return (
      <ExamScreen
        exam={screen.exam}
        attempt={screen.attempt}
        onExit={() => setScreen({ name: "home" })}
        onSubmit={(attempt) => handleSubmitted(screen.exam, attempt)}
      />
    );
  }

  if (screen.name === "result") {
    return (
      <ResultScreen
        exam={screen.exam}
        attempt={screen.attempt}
        score={screen.score}
        onHome={() => setScreen({ name: "home" })}
        onRetake={() => setScreen({ name: "instructions", exam: screen.exam })}
        onReviewPaper={() => setScreen({ name: "review", exam: screen.exam })}
      />
    );
  }

  if (screen.name === "settings") {
    return (
      <SettingsScreen
        settings={settings}
        onSave={(next) => void handleSaveSettings(next)}
        onBack={() => setScreen({ name: "home" })}
      />
    );
  }

  return (
    <HomeScreen
      exams={exams}
      attempts={attempts}
      settings={settings}
      onImport={() => setScreen({ name: "import" })}
      onOnlinePapers={() => setScreen({ name: "online" })}
      onAnalytics={() => setScreen({ name: "analytics" })}
      onSettings={() => setScreen({ name: "settings" })}
      onStart={(exam) => setScreen({ name: "instructions", exam })}
      onResume={handleResume}
      onReview={(exam) => setScreen({ name: "review", exam })}
      onResult={handleResult}
      onDeleteExam={(exam) => void handleDeleteExam(exam)}
      onDeleteAttempt={(attempt) => void handleDeleteAttempt(attempt)}
    />
  );
}
