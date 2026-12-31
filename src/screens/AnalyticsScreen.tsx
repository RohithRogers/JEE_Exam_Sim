import { useMemo } from "react";
import type { Attempt, Exam } from "../types";
import { formatScore, formatTime, scoreAttempt } from "../lib/scoring";

interface AnalyticsScreenProps {
  exams: Exam[];
  attempts: Attempt[];
  onBack: () => void;
  onOpenResult: (attempt: Attempt, exam: Exam) => void;
}

export function AnalyticsScreen({ exams, attempts, onBack, onOpenResult }: AnalyticsScreenProps) {
  const rows = useMemo(() => {
    const examMap = new Map(exams.map((exam) => [exam.id, exam]));
    return attempts
      .filter((a) => a.submittedAt)
      .sort((a, b) => (a.submittedAt ?? a.startedAt) - (b.submittedAt ?? b.startedAt))
      .map((attempt) => {
        const exam = examMap.get(attempt.examId);
        if (!exam) return null;
        const score = scoreAttempt(exam, attempt);
        const pct = score.max > 0 ? Math.max(0, Math.min(100, (score.total / score.max) * 100)) : 0;
        const avgTimePerQ =
          score.questions.length > 0 ? score.timeTakenSec / score.questions.length : 0;
        return { attempt, exam, score, pct, avgTimePerQ };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));
  }, [exams, attempts]);

  const maxAvgTime = Math.max(1, ...rows.map((r) => r.avgTimePerQ));

  return (
    <div className="app-shell page-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">JEE</div>
          <div>
            <div className="brand-title">Analytics</div>
            <div className="brand-subtitle">Progress across completed tests</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={onBack}>
            Back to home
          </button>
        </div>
      </header>

      <main className="page-main">
        {rows.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📈</div>
            <h3>No completed tests yet</h3>
            <p>Finish a test to see your score trend and timing progress across attempts.</p>
            <button className="btn btn-primary" onClick={onBack}>
              Back to home
            </button>
          </div>
        ) : (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
                gap: 16,
                marginBottom: 24,
              }}
            >
              <section className="panel" style={{ padding: 16 }}>
                <h2 style={{ fontSize: 16, margin: "0 0 12px" }}>Score trend (% of max marks)</h2>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {rows.map((r, index) => (
                    <div key={r.attempt.id}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "65%" }}>
                          #{index + 1} · {r.exam.title}
                        </span>
                        <strong>
                          {formatScore(r.score.total)} / {formatScore(r.score.max)} ({r.pct.toFixed(0)}%)
                        </strong>
                      </div>
                      <div style={{ height: 12, borderRadius: 999, background: "#e5e7eb", overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${r.pct}%`,
                            height: "100%",
                            borderRadius: 999,
                            background: r.score.total >= 0 ? "#2563eb" : "#dc2626",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="panel" style={{ padding: 16 }}>
                <h2 style={{ fontSize: 16, margin: "0 0 12px" }}>Average time / question per attempt</h2>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {rows.map((r, index) => (
                    <div key={r.attempt.id}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "65%" }}>
                          #{index + 1} · {r.exam.title}
                        </span>
                        <strong>{Math.round(r.avgTimePerQ)}s / Q</strong>
                      </div>
                      <div style={{ height: 12, borderRadius: 999, background: "#e5e7eb", overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${Math.max(2, (r.avgTimePerQ / maxAvgTime) * 100)}%`,
                            height: "100%",
                            borderRadius: 999,
                            background: "#7c3aed",
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <section className="section-block">
              <div className="section-heading-row">
                <h2>Attempt history</h2>
                <span className="muted">{rows.length} completed</span>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Paper</th>
                      <th>Date</th>
                      <th>Score</th>
                      <th>Correct</th>
                      <th>Wrong</th>
                      <th>Time taken</th>
                      <th>Avg / Q</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...rows].reverse().map((r) => (
                      <tr key={r.attempt.id}>
                        <td><strong>{r.exam.title}</strong></td>
                        <td>{new Date(r.attempt.submittedAt ?? r.attempt.startedAt).toLocaleDateString("en-IN")}</td>
                        <td className="score-cell">{formatScore(r.score.total)} / {formatScore(r.score.max)}</td>
                        <td>{r.score.correct}</td>
                        <td>{r.score.wrong}</td>
                        <td>{formatTime(r.score.timeTakenSec)}</td>
                        <td>{Math.round(r.avgTimePerQ)}s</td>
                        <td>
                          <button className="btn btn-tiny" onClick={() => onOpenResult(r.attempt, r.exam)}>
                            View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
