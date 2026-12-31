import { useMemo, useState } from "react";
import type { Exam, QuestionType } from "../types";

interface InstructionsScreenProps {
  exam: Exam;
  onStart: (durationSec: number) => void;
  onCancel: () => void;
}

const TIMER_PRESETS = [
  { id: "easy", label: "Easy", minutes: 180, note: "3 hours" },
  { id: "moderate", label: "Moderate", minutes: 120, note: "2 hours" },
  { id: "difficult", label: "Difficult", minutes: 60, note: "1 hour" },
] as const;

const TYPE_LABELS: Record<QuestionType, string> = {
  mcq: "Single-choice MCQ",
  multi_mcq: "Multiple-correct MCQ",
  numerical: "Numerical value",
};

export function InstructionsScreen({ exam, onStart, onCancel }: InstructionsScreenProps) {
  const initialMinutes = Math.max(1, Math.round(exam.durationSec / 60));
  const [minutes, setMinutes] = useState<number>(initialMinutes);

  const summary = useMemo(() => {
    const byType = new Map<
      QuestionType,
      { type: QuestionType; count: number; marksSet: Set<number>; negSet: Set<number> }
    >();
    const bySubject = new Map<string, { subject: string; count: number; maxMarks: number }>();

    let maxMarks = 0;
    for (const q of exam.questions) {
      maxMarks += q.marks;
      const t = byType.get(q.type) ?? {
        type: q.type,
        count: 0,
        marksSet: new Set<number>(),
        negSet: new Set<number>(),
      };
      t.count += 1;
      t.marksSet.add(q.marks);
      t.negSet.add(q.negativeMarks);
      byType.set(q.type, t);

      const section = exam.sections.find((s) => s.id === q.sectionId);
      const subjectName = section?.subject ?? "General";
      const s = bySubject.get(subjectName) ?? { subject: subjectName, count: 0, maxMarks: 0 };
      s.count += 1;
      s.maxMarks += q.marks;
      bySubject.set(subjectName, s);
    }

    return {
      maxMarks,
      types: [...byType.values()],
      subjects: [...bySubject.values()],
    };
  }, [exam]);

  function handleStart() {
    const safeMinutes = Math.max(1, Math.min(600, Math.round(minutes || initialMinutes)));
    onStart(safeMinutes * 60);
  }

  return (
    <div className="app-shell page-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">JEE</div>
          <div>
            <div className="brand-title">Test Instructions</div>
            <div className="brand-subtitle">{exam.title}</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={onCancel}>
            Back
          </button>
        </div>
      </header>

      <main className="page-main narrow">
        <div className="page-heading">
          <p className="eyebrow">Before you begin</p>
          <h1>{exam.title}</h1>
          <p className="muted">
            {exam.questions.length} questions · {summary.maxMarks} max marks ·{" "}
            {exam.sections.length} section{exam.sections.length === 1 ? "" : "s"}
          </p>
        </div>

        <section className="panel">
          <div className="panel-title-row">
            <h2>Question format &amp; marking scheme</h2>
          </div>
          <div className="table-wrap" style={{ marginTop: 8 }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Question type</th>
                  <th>Count</th>
                  <th>Correct</th>
                  <th>Wrong</th>
                  <th>Unattempted</th>
                </tr>
              </thead>
              <tbody>
                {summary.types.map((item) => (
                  <tr key={item.type}>
                    <td><strong>{TYPE_LABELS[item.type]}</strong></td>
                    <td>{item.count}</td>
                    <td style={{ color: "#16a34a", fontWeight: 600 }}>
                      +{[...item.marksSet].join(" / +")}
                    </td>
                    <td style={{ color: "#dc2626", fontWeight: 600 }}>
                      -{[...item.negSet].join(" / -")}
                    </td>
                    <td>0</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title-row">
            <h2>Subject distribution</h2>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginTop: 8 }}>
            {summary.subjects.map((item) => (
              <div
                key={item.subject}
                style={{
                  padding: "12px 14px",
                  borderRadius: 10,
                  border: "1px solid #e5e7eb",
                  background: "#f8fafc",
                }}
              >
                <div style={{ fontWeight: 700, fontSize: 15 }}>{item.subject}</div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {item.count} question{item.count === 1 ? "" : "s"} · {item.maxMarks} marks
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title-row">
            <h2>Set test timer</h2>
            <span className="optional-pill">Editable</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginTop: 12 }}>
            {TIMER_PRESETS.map((preset) => {
              const active = minutes === preset.minutes;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setMinutes(preset.minutes)}
                  style={{
                    padding: "12px 14px",
                    borderRadius: 10,
                    border: active ? "2px solid #2563eb" : "1px solid #d1d5db",
                    background: active ? "#eff6ff" : "#ffffff",
                    color: active ? "#1d4ed8" : "#111827",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{preset.label}</div>
                  <div style={{ fontSize: 13, opacity: 0.8, marginTop: 2 }}>{preset.note}</div>
                </button>
              );
            })}
          </div>
          <label className="field field-small" style={{ marginTop: 14 }}>
            <span>Custom duration (minutes)</span>
            <input
              type="number"
              min={1}
              max={600}
              value={minutes}
              onChange={(event) => setMinutes(Math.max(1, Number(event.target.value || 1)))}
            />
          </label>
        </section>

        <div className="page-actions">
          <button className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary btn-large" onClick={handleStart}>
            Begin test ({minutes} min)
          </button>
        </div>
      </main>
    </div>
  );
}
