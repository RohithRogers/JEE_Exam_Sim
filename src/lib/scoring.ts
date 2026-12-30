import type { Attempt, Exam, Question, QuestionScore, ScoreResult, SectionScore, Subject, SubjectScore } from "../types";

function isAnswered(question: Question, response: Attempt["responses"][string] | undefined): boolean {
  if (!response) return false;
  if (question.type === "mcq") return Boolean(response.selectedOptionId);
  if (question.type === "multi_mcq") return Boolean(response.selectedOptionIds?.length);
  return response.numericalAnswer.trim().length > 0;
}

function isCorrect(question: Question, response: Attempt["responses"][string] | undefined): boolean {
  if (!response) return false;
  const expectedRaw = question.correctAnswer.trim();
  if (!expectedRaw) return false;
  if (question.type === "mcq") return response.selectedOptionId === expectedRaw;
  if (question.type === "multi_mcq") {
    const selected = [...new Set(response.selectedOptionIds ?? [])].sort().join(",");
    const expected = [...new Set(expectedRaw.split(",").map((s) => s.trim()).filter(Boolean))]
      .sort()
      .join(",");
    return selected.length > 0 && selected === expected;
  }
  const answer = Number.parseFloat(response.numericalAnswer);
  const expected = Number.parseFloat(expectedRaw);
  if (!Number.isFinite(answer) || !Number.isFinite(expected)) {
    return response.numericalAnswer.trim() === expectedRaw;
  }
  return Math.abs(answer - expected) <= 0.01;
}

export function scoreAttempt(exam: Exam, attempt: Attempt): ScoreResult {
  const questions: QuestionScore[] = [];
  const sectionMap = new Map<string, SectionScore>();
  const subjectMap = new Map<Subject, SubjectScore>();

  for (const section of exam.sections) {
    sectionMap.set(section.id, {
      section,
      total: 0,
      max: 0,
      correct: 0,
      wrong: 0,
      unattempted: 0,
    });
  }

  for (const question of exam.questions) {
    const response = attempt.responses[question.id];
    const hasKey = question.correctAnswer.trim().length > 0;
    const answered = isAnswered(question, response);
    const correct = answered && hasKey && isCorrect(question, response);
    const earned = !hasKey ? 0 : correct ? question.marks : answered ? -question.negativeMarks : 0;
    questions.push({ question, response, answered, correct, earned });

    const sectionScore =
      sectionMap.get(question.sectionId) ??
      ({
        section: {
          id: question.sectionId,
          name: "General",
          subject: "General",
        },
        total: 0,
        max: 0,
        correct: 0,
        wrong: 0,
        unattempted: 0,
      } satisfies SectionScore);
    sectionScore.total += earned;
    sectionScore.max += question.marks;
    if (!answered) sectionScore.unattempted += 1;
    else if (correct) sectionScore.correct += 1;
    else sectionScore.wrong += 1;
    sectionMap.set(sectionScore.section.id, sectionScore);

    const subject = sectionScore.section.subject;
    const subjectScore: SubjectScore = subjectMap.get(subject) ?? {
      subject,
      total: 0,
      max: 0,
      correct: 0,
      wrong: 0,
      unattempted: 0,
      questionCount: 0,
      totalTimeSec: 0,
      avgTimeSec: 0,
    };
    subjectScore.total += earned;
    subjectScore.max += question.marks;
    subjectScore.questionCount += 1;
    subjectScore.totalTimeSec += response?.timeSpentSec ?? 0;
    if (!answered) subjectScore.unattempted += 1;
    else if (correct) subjectScore.correct += 1;
    else subjectScore.wrong += 1;
    subjectMap.set(subject, subjectScore);
  }

  const bySubject = [...subjectMap.values()].map((item) => ({
    ...item,
    avgTimeSec: item.questionCount > 0 ? item.totalTimeSec / item.questionCount : 0,
  }));

  const correct = questions.filter((question) => question.correct).length;
  const answered = questions.filter((question) => question.answered).length;
  const total = questions.reduce((sum, question) => sum + question.earned, 0);
  const max = questions.reduce((sum, question) => sum + question.question.marks, 0);
  const timeTakenSec = Math.max(
    1,
    Math.floor(
      ((attempt.submittedAt ?? Date.now()) - attempt.startedAt) / 1000,
    ),
  );

  return {
    total,
    max,
    correct,
    wrong: answered - correct,
    unattempted: questions.length - answered,
    bySection: [...sectionMap.values()],
    bySubject,
    questions,
    timeTakenSec,
  };
}

export function formatScore(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}
