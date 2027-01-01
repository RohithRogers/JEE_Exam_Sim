import type { AppSettings, Attempt, Exam } from "../types";
import { formatClock, formatScore, scoreAttempt } from "../lib/scoring";

interface HomeScreenProps {
  exams: Exam[];
  attempts: Attempt[];
  settings: AppSettings;
  onImport: () => void;
  onOnlinePapers: () => void;
  onAnalytics: () => void;
  onStart: (exam: Exam) => void;
  onResume: (attempt: Attempt, exam: Exam) => void;
  onReview: (exam: Exam) => void;
  onResult: (attempt: Attempt, exam: Exam) => void;
  onDeleteExam: (exam: Exam) => void;
  onDeleteAttempt: (attempt: Attempt) => void;
  onSettings: () => void;
}

function formatDate(value: string): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

function remainingLabel(attempt: Attempt): string {
  const remaining = Math.max(0, Math.floor((attempt.deadline - Date.now()) / 1000));
  return remaining > 0 ? `${formatClock(remaining)} left` : "expired";
}

export function HomeScreen({
  exams,
  attempts,
  settings,
  onImport,
  onOnlinePapers,
  onAnalytics,
  onStart,
  onResume,
  onReview,
  onResult,
  onDeleteExam,
  onDeleteAttempt,
  onSettings,
}: HomeScreenProps) {
  const active = attempts.filter((attempt) => !attempt.submittedAt && attempt.deadline > Date.now());
  const finished = attempts.filter((attempt) => attempt.submittedAt).slice(0, 6);
  const examById = new Map(exams.map((exam) => [exam.id, exam]));

  return (
    <div className="app-shell home-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">JEE</div>
          <div>
            <div className="brand-title">Main Simulator</div>
            <div className="brand-subtitle">Offline practice · Windows</div>
          </div>
        </div>
        <div className="header-actions">
          <span className="candidate-chip">{settings.candidateName || "Personal use"}</span>
          <button className="btn btn-ghost" onClick={onOnlinePapers}>
            Online Papers
          </button>
          <button className="btn btn-ghost" onClick={onAnalytics}>
            Analytics
          </button>
          <button className="btn btn-ghost" onClick={onSettings}>
            Settings
          </button>
        </div>
      </header>

      <main className="home-main">
        <section className="hero">
          <div>
            <p className="eyebrow">JEE Main CBT practice</p>
            <h1>Your paper. Your timer. Your exam.</h1>
            <p className="hero-copy">
              Import a question paper and answer key, review the extracted questions, then take a
              timed exam in a clean CBT-style interface. Everything stays on this computer.
            </p>
            <button className="btn btn-primary btn-large" onClick={onImport}>
              Import a question paper
            </button>
          </div>
          <div className="hero-panel">
            <div className="hero-stat">
              <span className="hero-stat-value">{exams.length}</span>
              <span>paper{exams.length === 1 ? "" : "s"} imported</span>
            </div>
            <div className="hero-stat">
              <span className="hero-stat-value">{attempts.filter((attempt) => attempt.submittedAt).length}</span>
              <span>tests completed</span>
            </div>
            <div className="hero-note">
              Supports schema 1.0 ZIP archives (<code>questions.json</code> + <code>images/*.png</code>) with KaTeX math.
            </div>
          </div>
        </section>

        {active.length > 0 && (
          <section className="section-block">
            <div className="section-heading-row">
              <h2>In progress</h2>
              <span className="muted">Resume where you left off</span>
            </div>
            <div className="card-grid">
              {active.map((attempt) => {
                const exam = examById.get(attempt.examId);
                if (!exam) return null;
                return (
                  <article className="paper-card active-card" key={attempt.id}>
                    <div className="paper-card-top">
                      <span className="status-pill status-live">Live attempt</span>
                      <span className="muted small">{remainingLabel(attempt)}</span>
                    </div>
                    <h3>{exam.title}</h3>
                    <p className="muted">
                      {exam.questions.length} questions · started{" "}
                      {new Date(attempt.startedAt).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                    <div className="card-actions">
                      <button className="btn btn-primary" onClick={() => onResume(attempt, exam)}>
                        Resume test
                      </button>
                      <button className="btn btn-ghost" onClick={() => onDeleteAttempt(attempt)}>
                        Discard
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <section className="section-block">
          <div className="section-heading-row">
            <h2>Question papers</h2>
            <span className="muted">{exams.length === 0 ? "Nothing imported yet" : "Ready to attempt"}</span>
          </div>

          {exams.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">ZIP</div>
              <h3>Import your first paper</h3>
              <p>
                Choose a JEE question paper ZIP archive containing <code>questions.json</code> and
                <code> images/*.png</code>. Review the questions before taking the test.
              </p>
              <button className="btn btn-primary" onClick={onImport}>
                Choose a ZIP
              </button>
            </div>
          ) : (
            <div className="card-grid">
              {exams.map((exam) => {
                const lastAttempt = attempts.find((attempt) => attempt.examId === exam.id && attempt.submittedAt);
                const score = lastAttempt ? scoreAttempt(exam, lastAttempt) : null;
                return (
                  <article className="paper-card" key={exam.id}>
                    <div className="paper-card-top">
                      <span className="status-pill">{exam.sections.length} section{exam.sections.length === 1 ? "" : "s"}</span>
                      <span className="muted small">{formatDate(exam.createdAt)}</span>
                    </div>
                    <h3>{exam.title}</h3>
                    <p className="muted">
                      {exam.questions.length} questions · {Math.round(exam.durationSec / 60)} minutes ·{" "}
                      {exam.questions.filter((question) => question.correctAnswer).length} answers
                    </p>
                    {score && (
                      <div className="last-score">
                        Last score: <strong>{formatScore(score.total)}</strong> / {formatScore(score.max)}
                      </div>
                    )}
                    <div className="card-actions">
                      <button className="btn btn-primary" onClick={() => onStart(exam)}>
                        Start test
                      </button>
                      <button className="btn btn-ghost" onClick={() => onReview(exam)}>
                        Review paper
                      </button>
                      <button className="btn btn-danger-ghost" onClick={() => onDeleteExam(exam)}>
                        Delete
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {finished.length > 0 && (
          <section className="section-block">
            <div className="section-heading-row">
              <h2>Recent results</h2>
              <span className="muted">Saved locally</span>
            </div>
            <div className="result-list">
              {finished.map((attempt) => {
                const exam = examById.get(attempt.examId);
                if (!exam) return null;
                const score = scoreAttempt(exam, attempt);
                return (
                  <button className="result-row" key={attempt.id} onClick={() => onResult(attempt, exam)}>
                    <span className="result-row-main">
                      <strong>{exam.title}</strong>
                      <span className="muted small">
                        {new Date(attempt.submittedAt ?? attempt.startedAt).toLocaleString("en-IN")}
                      </span>
                    </span>
                    <span className="result-row-score">
                      {formatScore(score.total)} / {formatScore(score.max)}
                    </span>
                    <span className="muted small">{Math.round(score.timeTakenSec / 60)} min</span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <footer className="app-footer">
        <span>Local-first · No account · No uploads</span>
        <span>Practice simulator, not affiliated with NTA</span>
      </footer>
    </div>
  );
}
