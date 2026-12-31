import { useState } from "react";
import type { Attempt, Exam, ScoreResult } from "../types";
import { formatScore, formatTime } from "../lib/scoring";
import { MathText } from "../components/MathText";

interface ResultScreenProps {
  exam: Exam;
  attempt: Attempt;
  score: ScoreResult;
  onHome: () => void;
  onRetake: () => void;
  onReviewPaper: () => void;
}

type Filter = "all" | "correct" | "wrong" | "unattempted";

export function ResultScreen({ exam, attempt, score, onHome, onRetake, onReviewPaper }: ResultScreenProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  function toggleExpand(questionId: string) {
    setExpandedIds((previous) => {
      const next = new Set(previous);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }
  const filtered = score.questions.filter((item) => {
    if (filter === "correct") return item.correct;
    if (filter === "wrong") return item.answered && !item.correct;
    if (filter === "unattempted") return !item.answered;
    return true;
  });

  function exportCsv() {
    const rows = [
      ["Question", "Section", "Type", "Your answer", "Correct answer", "Result", "Marks"],
      ...score.questions.map((item) => [
        String(item.question.number),
        exam.sections.find((section) => section.id === item.question.sectionId)?.name ?? "General",
        item.question.type,
        item.question.type === "mcq"
          ? item.response?.selectedOptionId ?? ""
          : item.response?.numericalAnswer ?? "",
        item.question.correctAnswer,
        !item.answered ? "Unattempted" : item.correct ? "Correct" : "Wrong",
        formatScore(item.earned),
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${exam.title.replace(/[^a-z0-9]+/gi, "-")}-result.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="app-shell page-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">JEE</div>
          <div>
            <div className="brand-title">Result</div>
            <div className="brand-subtitle">{exam.title}</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={onReviewPaper}>
            Review paper
          </button>
          <button className="btn btn-ghost" onClick={onHome}>
            Home
          </button>
          <button className="btn btn-primary" onClick={onRetake}>
            Retake
          </button>
        </div>
      </header>

      <main className="page-main">
        <section className="result-hero">
          <div>
            <p className="eyebrow">Attempt complete</p>
            <h1>
              {formatScore(score.total)} <span className="score-denominator">/ {formatScore(score.max)}</span>
            </h1>
            <p className="muted">
              {score.correct} correct · {score.wrong} wrong · {score.unattempted} unattempted ·{" "}
              {formatTime(score.timeTakenSec)} taken
            </p>
            <p className="muted small">
              Submitted {attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleString("en-IN") : "just now"}
            </p>
          </div>
          <div className="result-actions">
            <button className="btn btn-ghost" onClick={() => window.print()}>
              Save as PDF
            </button>
            <button className="btn btn-ghost" onClick={exportCsv}>
              Export CSV
            </button>
            <button className="btn btn-primary" onClick={onRetake}>
              Take again
            </button>
          </div>
        </section>

        <section className="section-block">
          <div className="section-heading-row">
            <h2>Performance feedback</h2>
            <span className="muted">Subject-wise score, timing &amp; accuracy</span>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: 16,
              marginBottom: 20,
            }}
          >
            {/* Overall outcome breakdown */}
            <div className="panel" style={{ padding: 16 }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 15 }}>Attempt breakdown</h3>
              {(() => {
                const totalQ = Math.max(1, score.questions.length);
                const cPct = (score.correct / totalQ) * 100;
                const wPct = (score.wrong / totalQ) * 100;
                const uPct = (score.unattempted / totalQ) * 100;
                return (
                  <>
                    <div
                      style={{
                        display: "flex",
                        height: 20,
                        borderRadius: 999,
                        overflow: "hidden",
                        background: "#e5e7eb",
                        marginBottom: 12,
                      }}
                    >
                      <div style={{ width: `${cPct}%`, background: "#16a34a" }} title={`Correct: ${score.correct}`} />
                      <div style={{ width: `${wPct}%`, background: "#dc2626" }} title={`Wrong: ${score.wrong}`} />
                      <div style={{ width: `${uPct}%`, background: "#94a3b8" }} title={`Unattempted: ${score.unattempted}`} />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                      <span><strong style={{ color: "#16a34a" }}>{score.correct}</strong> Correct ({cPct.toFixed(0)}%)</span>
                      <span><strong style={{ color: "#dc2626" }}>{score.wrong}</strong> Wrong ({wPct.toFixed(0)}%)</span>
                      <span><strong style={{ color: "#64748b" }}>{score.unattempted}</strong> Skipped ({uPct.toFixed(0)}%)</span>
                    </div>
                  </>
                );
              })()}
            </div>

            {/* Subject-wise marks bar chart */}
            <div className="panel" style={{ padding: 16 }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 15 }}>Subject-wise marks</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {score.bySubject.map((item) => {
                  const pct = item.max > 0 ? Math.max(0, Math.min(100, (item.total / item.max) * 100)) : 0;
                  return (
                    <div key={item.subject}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                        <strong>{item.subject}</strong>
                        <span>{formatScore(item.total)} / {formatScore(item.max)}</span>
                      </div>
                      <div style={{ height: 12, borderRadius: 999, background: "#e5e7eb", overflow: "hidden" }}>
                        <div
                          style={{
                            width: `${pct}%`,
                            height: "100%",
                            borderRadius: 999,
                            background: item.total >= 0 ? "#2563eb" : "#dc2626",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Subject-wise average time per question bar chart */}
            <div className="panel" style={{ padding: 16 }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 15 }}>Avg time / question (by subject)</h3>
              {(() => {
                const maxAvg = Math.max(1, ...score.bySubject.map((item) => item.avgTimeSec));
                return (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {score.bySubject.map((item) => {
                      const pct = Math.max(0, Math.min(100, (item.avgTimeSec / maxAvg) * 100));
                      return (
                        <div key={item.subject}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 4 }}>
                            <strong>{item.subject}</strong>
                            <span>{Math.round(item.avgTimeSec)}s</span>
                          </div>
                          <div style={{ height: 12, borderRadius: 999, background: "#e5e7eb", overflow: "hidden" }}>
                            <div
                              style={{
                                width: `${pct}%`,
                                height: "100%",
                                borderRadius: 999,
                                background: "#7c3aed",
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Subject</th>
                  <th>Score</th>
                  <th>Max</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th>Unattempted</th>
                  <th>Total time</th>
                  <th>Avg time / Q</th>
                </tr>
              </thead>
              <tbody>
                {score.bySubject.map((item) => (
                  <tr key={item.subject}>
                    <td><strong>{item.subject}</strong></td>
                    <td className="score-cell">{formatScore(item.total)}</td>
                    <td>{formatScore(item.max)}</td>
                    <td>{item.correct}</td>
                    <td>{item.wrong}</td>
                    <td>{item.unattempted}</td>
                    <td>{formatTime(item.totalTimeSec)}</td>
                    <td>{Math.round(item.avgTimeSec)}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="section-block">
          <div className="section-heading-row">
            <h2>Section breakdown</h2>
            <span className="muted">Marks include negative marking</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Section</th>
                  <th>Score</th>
                  <th>Max</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th>Unattempted</th>
                </tr>
              </thead>
              <tbody>
                {score.bySection.map((section) => (
                  <tr key={section.section.id}>
                    <td>{section.section.name}</td>
                    <td className="score-cell">{formatScore(section.total)}</td>
                    <td>{formatScore(section.max)}</td>
                    <td>{section.correct}</td>
                    <td>{section.wrong}</td>
                    <td>{section.unattempted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="section-block">
          <div className="section-heading-row">
            <h2>Question review</h2>
            <div className="filter-pills">
              {(["all", "correct", "wrong", "unattempted"] as Filter[]).map((value) => (
                <button
                  key={value}
                  className={`filter-pill ${filter === value ? "active" : ""}`}
                  onClick={() => setFilter(value)}
                >
                  {value === "all" ? "All" : value[0].toUpperCase() + value.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="review-result-list">
            {filtered.map((item) => {
              const section = exam.sections.find((entry) => entry.id === item.question.sectionId);
              const qTimeSec = item.response?.timeSpentSec ?? 0;
              const avgOverall =
                score.questions.length > 0 ? score.timeTakenSec / score.questions.length : 0;
              const isSlowWrong = item.answered && !item.correct && qTimeSec > avgOverall;
              const isExpanded = expandedIds.has(item.question.id);
              const qImages =
                item.question.imageDataUrls && item.question.imageDataUrls.length > 0
                  ? item.question.imageDataUrls
                  : item.question.imageDataUrl
                    ? [item.question.imageDataUrl]
                    : [];
              const correctSet = new Set(
                item.question.correctAnswer
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              );
              const selectedSet = new Set(
                item.question.type === "multi_mcq"
                  ? item.response?.selectedOptionIds ?? []
                  : item.response?.selectedOptionId
                    ? [item.response.selectedOptionId]
                    : [],
              );
              return (
                <article
                  className={`result-question ${item.correct ? "is-correct" : item.answered ? "is-wrong" : "is-skipped"}`}
                  key={item.question.id}
                  onClick={() => toggleExpand(item.question.id)}
                  style={{ cursor: "pointer" }}
                >
                  <div className="result-question-head">
                    <div>
                      <strong>Question {item.question.number}</strong>
                      <span className="muted small"> · {section?.name ?? "General"}</span>
                      <span className="muted small"> · {qTimeSec}s</span>
                      {isSlowWrong && (
                        <span
                          style={{
                            marginLeft: 8,
                            fontSize: 11,
                            fontWeight: 700,
                            padding: "2px 6px",
                            borderRadius: 999,
                            background: "#fef3c7",
                            color: "#92400e",
                          }}
                        >
                          Slow &amp; wrong
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className={`result-badge ${item.correct ? "good" : item.answered ? "bad" : "neutral"}`}>
                        {item.correct ? `+${formatScore(item.earned)}` : item.answered ? formatScore(item.earned) : "Not attempted"}
                      </span>
                      <span className="muted small" aria-hidden="true">
                        {isExpanded ? "▲" : "▼"}
                      </span>
                    </div>
                  </div>
                  <div className="result-question-body">
                    <div>
                      <span className="muted small">Your answer</span>
                      <div className="answer-pill">
                        {item.question.type === "mcq"
                          ? item.response?.selectedOptionId || "—"
                          : item.question.type === "multi_mcq"
                            ? (item.response?.selectedOptionIds?.join(", ") || "—")
                            : item.response?.numericalAnswer || "—"}
                      </div>
                    </div>
                    <div>
                      <span className="muted small">Correct answer</span>
                      <div className="answer-pill correct">
                        {item.question.correctAnswer || "Not set"}
                      </div>
                    </div>
                    <div className="result-question-text muted">
                      {isExpanded ? (
                        <span className="small">Click to collapse</span>
                      ) : item.question.stem ? (
                        <MathText text={item.question.stem.slice(0, 140) + (item.question.stem.length > 140 ? "…" : "")} />
                      ) : item.question.imageDataUrl ? (
                        "Source-image question (click to expand)"
                      ) : (
                        "No text"
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div
                      onClick={(event) => event.stopPropagation()}
                      style={{
                        marginTop: 12,
                        paddingTop: 12,
                        borderTop: "1px solid #e5e7eb",
                        cursor: "default",
                      }}
                    >
                      <div className="question-stem" style={{ marginBottom: 12 }}>
                        <MathText text={item.question.stem || "Question text is not available."} />
                      </div>
                      {qImages.length > 0 && (
                        <div className="question-image-wrap" style={{ marginBottom: 12 }}>
                          {qImages.map((src, idx) => (
                            <img
                              key={idx}
                              className="question-image"
                              src={src}
                              alt={`Question ${item.question.number} figure ${idx + 1}`}
                            />
                          ))}
                        </div>
                      )}
                      {(item.question.type === "mcq" || item.question.type === "multi_mcq") &&
                        item.question.options.length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            {item.question.options.map((opt) => {
                              const isRight = correctSet.has(opt.id);
                              const isPicked = selectedSet.has(opt.id);
                              const borderColor = isRight
                                ? "#16a34a"
                                : isPicked
                                  ? "#dc2626"
                                  : "#e5e7eb";
                              const bg = isRight
                                ? "#f0fdf4"
                                : isPicked
                                  ? "#fef2f2"
                                  : "#ffffff";
                              return (
                                <div
                                  key={opt.id}
                                  style={{
                                    display: "flex",
                                    alignItems: "flex-start",
                                    gap: 10,
                                    padding: "10px 12px",
                                    borderRadius: 8,
                                    border: `1.5px solid ${borderColor}`,
                                    background: bg,
                                  }}
                                >
                                  <strong style={{ minWidth: 20 }}>{opt.id}.</strong>
                                  <div style={{ flex: 1 }}>
                                    {opt.text && <MathText text={opt.text} />}
                                    {opt.imageDataUrl && (
                                      <img
                                        src={opt.imageDataUrl}
                                        alt={`Option ${opt.id}`}
                                        style={{ display: "block", maxWidth: "100%", maxHeight: 160, marginTop: opt.text ? 6 : 0 }}
                                      />
                                    )}
                                  </div>
                                  {isRight && (
                                    <span style={{ fontSize: 12, fontWeight: 700, color: "#15803d" }}>
                                      Correct
                                    </span>
                                  )}
                                  {!isRight && isPicked && (
                                    <span style={{ fontSize: 12, fontWeight: 700, color: "#b91c1c" }}>
                                      Your choice
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                    </div>
                  )}
                </article>
              );
            })}
            {filtered.length === 0 && <div className="empty-state compact">No questions in this filter.</div>}
          </div>
        </section>
      </main>
    </div>
  );
}
