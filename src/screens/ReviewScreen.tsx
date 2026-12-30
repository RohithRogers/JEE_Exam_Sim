import { useMemo, useState } from "react";
import type { AppSettings, Exam, Option, Question } from "../types";
import { DEFAULT_MARKS, DEFAULT_NEGATIVE } from "../types";
import { aiExtractQuestion } from "../lib/ai";

interface ReviewScreenProps {
  exam: Exam;
  settings: AppSettings;
  onSave: (exam: Exam) => void;
  onStart: (exam: Exam) => void;
  onCancel: () => void;
  onSettings: () => void;
}

function cloneExam(exam: Exam): Exam {
  return JSON.parse(JSON.stringify(exam)) as Exam;
}

export function ReviewScreen({ exam, settings, onSave, onStart, onCancel, onSettings }: ReviewScreenProps) {
  const [draft, setDraft] = useState<Exam>(() => cloneExam(exam));
  const [selectedId, setSelectedId] = useState<string>(() => exam.questions[0]?.id ?? "");
  const [filterSection, setFilterSection] = useState("all");
  const [busyAi, setBusyAi] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const selected = draft.questions.find((question) => question.id === selectedId) ?? draft.questions[0];
  const missingAnswers = draft.questions.filter((question) => !question.correctAnswer.trim()).length;
  const visibleQuestions = useMemo(
    () =>
      draft.questions.filter(
        (question) => filterSection === "all" || question.sectionId === filterSection,
      ),
    [draft.questions, filterSection],
  );

  function updateQuestion(questionId: string, patch: Partial<Question>) {
    setDraft((previous) => ({
      ...previous,
      questions: previous.questions.map((question) =>
        question.id === questionId ? { ...question, ...patch } : question,
      ),
    }));
  }

  function updateOption(questionId: string, optionId: string, text: string) {
    setDraft((previous) => ({
      ...previous,
      questions: previous.questions.map((question) => {
        if (question.id !== questionId) return question;
        const options = question.options.map((option) =>
          option.id === optionId ? { ...option, text } : option,
        );
        return { ...question, options };
      }),
    }));
  }

  function addQuestion() {
    const section = draft.sections[0] ?? {
      id: "general",
      name: "General",
      subject: "General" as const,
    };
    const maxNumber = draft.questions
      .filter((question) => question.sectionId === section.id)
      .reduce((max, question) => Math.max(max, question.number), 0);
    const question: Question = {
      id: `q-${section.id}-${maxNumber + 1}-${crypto.randomUUID().slice(0, 6)}`,
      number: maxNumber + 1,
      sectionId: section.id,
      type: "mcq",
      stem: "",
      options: ["A", "B", "C", "D"].map((id) => ({ id, text: "" })),
      correctAnswer: "",
      renderMode: "text",
      marks: DEFAULT_MARKS,
      negativeMarks: DEFAULT_NEGATIVE,
    };
    setDraft((previous) => ({
      ...previous,
      sections: previous.sections.length > 0 ? previous.sections : [section],
      questions: [...previous.questions, question],
    }));
    setSelectedId(question.id);
    setFilterSection("all");
  }

  function deleteQuestion(questionId: string) {
    if (draft.questions.length <= 1) {
      setError("A paper needs at least one question.");
      return;
    }
    setDraft((previous) => ({
      ...previous,
      questions: previous.questions.filter((question) => question.id !== questionId),
    }));
    setSelectedId(draft.questions.find((question) => question.id !== questionId)?.id ?? "");
  }

  async function runAi() {
    if (!selected) return;
    setBusyAi(true);
    setError("");
    setMessage("");
    try {
      const patch = await aiExtractQuestion(selected.imageDataUrl ?? "", settings, selected);
      if (patch.stem) updateQuestion(selected.id, patch);
      setMessage("AI suggestions applied. Check the text and answer before saving.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "AI extraction failed.");
    } finally {
      setBusyAi(false);
    }
  }

  function save(): Exam {
    const clean: Exam = {
      ...draft,
      title: draft.title.trim() || "Untitled JEE Paper",
      questions: draft.questions.map((question) => ({
        ...question,
        stem: question.stem.trim(),
        options:
          question.type === "mcq"
            ? ["A", "B", "C", "D"].map((id) => {
                const existing = question.options.find((option) => option.id === id);
                return { id, text: existing?.text.trim() ?? "" };
              })
            : question.options,
      })),
    };
    onSave(clean);
    return clean;
  }

  function start() {
    if (missingAnswers > 0) {
      const proceed = window.confirm(
        `${missingAnswers} question(s) have no correct answer. You can still take the test, but scoring will be incomplete. Continue?`,
      );
      if (!proceed) return;
    }
    const clean = save();
    onStart(clean);
  }

  return (
    <div className="app-shell review-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">JEE</div>
          <div>
            <div className="brand-title">Review paper</div>
            <div className="brand-subtitle">Step 2 of 2 · correct anything the parser missed</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={onSettings}>
            Settings
          </button>
          <button className="btn btn-ghost" onClick={onCancel}>
            Back
          </button>
          <button className="btn btn-ghost" onClick={save}>
            Save
          </button>
          <button className="btn btn-primary" onClick={start}>
            Start test
          </button>
        </div>
      </header>

      <div className="review-layout">
        <aside className="review-sidebar">
          <div className="sidebar-heading">
            <div>
              <strong>{draft.questions.length} questions</strong>
              <div className="muted small">{missingAnswers} missing answers</div>
            </div>
            <button className="btn btn-tiny" onClick={addQuestion}>
              + Add
            </button>
          </div>

          <div className="filter-pills">
            <button
              className={`filter-pill ${filterSection === "all" ? "active" : ""}`}
              onClick={() => setFilterSection("all")}
            >
              All
            </button>
            {draft.sections.map((section) => (
              <button
                key={section.id}
                className={`filter-pill ${filterSection === section.id ? "active" : ""}`}
                onClick={() => setFilterSection(section.id)}
              >
                {section.name.replace(" Section ", " ")}
              </button>
            ))}
          </div>

          <div className="question-list">
            {visibleQuestions.map((question) => (
              <button
                key={question.id}
                className={`question-list-item ${question.id === selected?.id ? "active" : ""}`}
                onClick={() => setSelectedId(question.id)}
              >
                <span className="question-number">{question.number}</span>
                <span className="question-list-text">
                  <span className="small">{question.type === "mcq" ? "MCQ" : "Numerical"}</span>
                  <span className="muted tiny">
                    {question.stem || (question.imageDataUrl ? "Source image" : "Empty question")}
                  </span>
                </span>
                <span
                  className={`answer-dot ${question.correctAnswer ? "done" : ""}`}
                  title={question.correctAnswer ? `Answer: ${question.correctAnswer}` : "Answer missing"}
                />
              </button>
            ))}
          </div>
        </aside>

        <main className="review-main">
          <div className="review-meta panel">
            <label className="field field-grow">
              <span>Paper title</span>
              <input
                value={draft.title}
                onChange={(event) => setDraft((previous) => ({ ...previous, title: event.target.value }))}
              />
            </label>
            <label className="field field-small">
              <span>Duration (minutes)</span>
              <input
                type="number"
                min={1}
                max={360}
                value={Math.round(draft.durationSec / 60)}
                onChange={(event) =>
                  setDraft((previous) => ({
                    ...previous,
                    durationSec: Math.max(60, Number(event.target.value || 180) * 60),
                  }))
                }
              />
            </label>
          </div>

          {draft.warnings && draft.warnings.length > 0 && (
            <div className="alert alert-warning review-notes">
              <strong>Import notes</strong>
              <ul>
                {draft.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          )}

          {selected ? (
            <div className="editor-panel">
              <div className="editor-toolbar">
                <div>
                  <span className="eyebrow">Question {selected.number}</span>
                  <h2>{selected.stem ? selected.stem.slice(0, 80) : "Source-image question"}</h2>
                  <span className="muted small">
                    {selected.sourcePage ? `PDF page ${selected.sourcePage} · ` : ""}
                    {selected.type === "mcq" ? "Multiple choice" : "Numerical"}
                  </span>
                </div>
                <div className="editor-actions">
                  {selected.imageDataUrl && (
                    <button className="btn btn-ghost" onClick={runAi} disabled={busyAi}>
                      {busyAi ? "Asking AI…" : "AI assist"}
                    </button>
                  )}
                  <button className="btn btn-danger-ghost" onClick={() => deleteQuestion(selected.id)}>
                    Delete
                  </button>
                </div>
              </div>

              {message && <div className="alert alert-success">{message}</div>}
              {error && <div className="alert alert-error">{error}</div>}

              <div className="meta-grid">
                <label className="field">
                  <span>Number</span>
                  <input
                    type="number"
                    min={1}
                    value={selected.number}
                    onChange={(event) =>
                      updateQuestion(selected.id, { number: Math.max(1, Number(event.target.value || 1)) })
                    }
                  />
                </label>
                <label className="field">
                  <span>Type</span>
                  <select
                    value={selected.type}
                    onChange={(event) =>
                      updateQuestion(selected.id, {
                        type: event.target.value === "numerical" ? "numerical" : "mcq",
                        options:
                          event.target.value === "mcq"
                            ? ["A", "B", "C", "D"].map((id) => ({
                                id,
                                text: selected.options.find((option) => option.id === id)?.text ?? "",
                              }))
                            : selected.options,
                      })
                    }
                  >
                    <option value="mcq">MCQ</option>
                    <option value="numerical">Numerical</option>
                  </select>
                </label>
                <label className="field">
                  <span>Section</span>
                  <select
                    value={selected.sectionId}
                    onChange={(event) => updateQuestion(selected.id, { sectionId: event.target.value })}
                  >
                    {draft.sections.map((section) => (
                      <option key={section.id} value={section.id}>
                        {section.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Marks</span>
                  <input
                    type="number"
                    min={0}
                    value={selected.marks}
                    onChange={(event) => updateQuestion(selected.id, { marks: Number(event.target.value || 0) })}
                  />
                </label>
                <label className="field">
                  <span>Negative</span>
                  <input
                    type="number"
                    min={0}
                    value={selected.negativeMarks}
                    onChange={(event) =>
                      updateQuestion(selected.id, { negativeMarks: Number(event.target.value || 0) })
                    }
                  />
                </label>
              </div>

              <div className="render-toggle">
                <span>Display mode</span>
                <label>
                  <input
                    type="radio"
                    checked={selected.renderMode === "text"}
                    onChange={() => updateQuestion(selected.id, { renderMode: "text" })}
                  />
                  Text
                </label>
                <label>
                  <input
                    type="radio"
                    checked={selected.renderMode === "image"}
                    disabled={!selected.imageDataUrl}
                    onChange={() => updateQuestion(selected.id, { renderMode: "image" })}
                  />
                  Source image
                </label>
              </div>

              {selected.imageDataUrl && (
                <div className="source-preview">
                  <div className="source-preview-label">Source crop from PDF</div>
                  <img src={selected.imageDataUrl} alt={`Source crop for question ${selected.number}`} />
                </div>
              )}

              <label className="field">
                <span>Question text</span>
                <textarea
                  rows={5}
                  value={selected.stem}
                  placeholder="Paste or correct the question text here. LaTeX between $...$ is supported."
                  onChange={(event) => updateQuestion(selected.id, { stem: event.target.value })}
                />
              </label>

              {selected.type === "mcq" ? (
                <div className="options-editor">
                  <div className="options-editor-head">
                    <span>Options</span>
                    <span className="muted small">Select the correct option</span>
                  </div>
                  {["A", "B", "C", "D"].map((optionId) => {
                    const option: Option =
                      selected.options.find((item) => item.id === optionId) ?? { id: optionId, text: "" };
                    return (
                      <div className="option-edit-row" key={optionId}>
                        <label className="correct-radio" title="Mark as correct">
                          <input
                            type="radio"
                            name={`correct-${selected.id}`}
                            checked={selected.correctAnswer === optionId}
                            onChange={() => updateQuestion(selected.id, { correctAnswer: optionId })}
                          />
                          <span>{optionId}</span>
                        </label>
                        <input
                          value={option.text}
                          placeholder={`Option ${optionId}`}
                          onChange={(event) => updateOption(selected.id, optionId, event.target.value)}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <label className="field field-small">
                  <span>Correct numerical answer</span>
                  <input
                    value={selected.correctAnswer}
                    placeholder="e.g. 42"
                    onChange={(event) => updateQuestion(selected.id, { correctAnswer: event.target.value })}
                  />
                </label>
              )}

              {selected.correctAnswer && (
                <div className="answer-summary">
                  Correct answer: <strong>{selected.correctAnswer}</strong>
                </div>
              )}
            </div>
          ) : (
            <div className="empty-state">
              <h3>No questions</h3>
              <p>Add a question or import another paper.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
