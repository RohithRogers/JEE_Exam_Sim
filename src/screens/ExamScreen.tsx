import { useEffect, useRef, useState } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import type { Attempt, AttemptResponse, Exam, Question } from "../types";
import { formatClock } from "../lib/scoring";
import { saveAttempt } from "../lib/storage";

interface ExamScreenProps {
  exam: Exam;
  attempt: Attempt;
  onExit: () => void;
  onSubmit: (attempt: Attempt) => void;
}

function defaultResponse(questionId: string): AttemptResponse {
  return {
    questionId,
    selectedOptionId: null,
    numericalAnswer: "",
    marked: false,
    status: "unvisited",
    timeSpentSec: 0,
    lastVisitedAt: Date.now(),
  };
}

function responseStatus(response: AttemptResponse): AttemptResponse["status"] {
  const answered =
    Boolean(response.selectedOptionId) ||
    Boolean(response.selectedOptionIds?.length) ||
    response.numericalAnswer.trim().length > 0;
  if (answered && response.marked) return "answered-marked";
  if (answered) return "answered";
  if (response.marked) return "marked";
  return "visited";
}

function ensureAttempt(attempt: Attempt, exam: Exam): Attempt {
  const responses: Record<string, AttemptResponse> = { ...attempt.responses };
  for (const question of exam.questions) {
    if (!responses[question.id]) responses[question.id] = defaultResponse(question.id);
  }
  const current =
    exam.questions.find((question) => question.id === attempt.currentQuestionId) ?? exam.questions[0];
  if (current) {
    const response = responses[current.id];
    if (response.status === "unvisited") {
      responses[current.id] = { ...response, status: "visited", lastVisitedAt: Date.now() };
    }
  }
  return {
    ...attempt,
    responses,
    currentQuestionId: current?.id ?? attempt.currentQuestionId,
  };
}

function replaceMulticolumn(tex: string): string {
  const marker = "\\multicolumn{";
  let result = tex;
  let searchFrom = 0;
  while (true) {
    const start = result.indexOf(marker, searchFrom);
    if (start === -1) break;
    const countEnd = result.indexOf("}", start + marker.length);
    if (countEnd === -1) break;
    const count = Math.max(1, Number(result.slice(start + marker.length, countEnd)) || 1);

    const alignStart = result.indexOf("{", countEnd + 1);
    if (alignStart === -1) break;
    const alignEnd = result.indexOf("}", alignStart + 1);
    if (alignEnd === -1) break;

    const bodyStart = result.indexOf("{", alignEnd + 1);
    if (bodyStart === -1) break;

    // Match balanced braces for the cell content (may contain \text{...}, etc.)
    let depth = 0;
    let bodyEnd = -1;
    for (let i = bodyStart; i < result.length; i++) {
      if (result[i] === "{") depth += 1;
      else if (result[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          bodyEnd = i;
          break;
        }
      }
    }
    if (bodyEnd === -1) break;

    const content = result.slice(bodyStart + 1, bodyEnd);
    const replacement = content + " & ".repeat(count - 1);
    result = result.slice(0, start) + replacement + result.slice(bodyEnd + 1);
    searchFrom = start + replacement.length;
  }
  return result;
}

function fixLatex(tex: string): string {
  const restored = tex
    .replace(/\t(?=(?:ext|heta|imes|o|an|au|riangle|ilde|op|iny|herefore|extbf|extit|extrm)\b)/g, "\\t")
    .replace(/\x08(?=(?:eta|inom|egin|ar|oldsymbol|ox|igcup|igcap|ullet|ackslash)\b)/g, "\\b")
    .replace(/\x0c(?=(?:rac|orall)\b)/g, "\\f")
    .replace(/\r(?=(?:ight|ho|m|eal|angle)\b)/g, "\\r");
  return restored.includes("\\multicolumn{") ? replaceMulticolumn(restored) : restored;
}

function MathText({ text }: { text: string }) {
  const parts = text.split(/(\$\$?[^$]+\$\$?)/g);
  return (
    <>
      {parts.map((part, index) => {
        const match = part.match(/^\$\$?([\s\S]+?)\$\$?$/);
        if (match) {
          const fixed = fixLatex(match[1]);
          const isBlock = fixed.includes("\\begin{array}") || part.startsWith("$$");
          const html = katex.renderToString(fixed, {
            throwOnError: false,
            displayMode: isBlock,
          });
          if (isBlock) {
            return (
              <div
                key={index}
                style={{ overflowX: "auto", maxWidth: "100%", margin: "8px 0" }}
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          return <span key={index} dangerouslySetInnerHTML={{ __html: html }} />;
        }
        return <span key={index}>{part}</span>;
      })}
    </>
  );
}

function QuestionBody({ question }: { question: Question }) {
  const images =
    question.imageDataUrls && question.imageDataUrls.length > 0
      ? question.imageDataUrls
      : question.imageDataUrl
        ? [question.imageDataUrl]
        : [];

  if (question.renderMode === "image" && images.length > 0) {
    return (
      <div className="question-image-wrap">
        {images.map((src, index) => (
          <img
            key={index}
            className="question-image"
            src={src}
            alt={`Question ${question.number} figure ${index + 1}`}
          />
        ))}
        {question.stem && (
          <details className="transcript">
            <summary>Extracted text</summary>
            <p><MathText text={question.stem} /></p>
          </details>
        )}
      </div>
    );
  }
  return (
    <div className="question-stem">
      <MathText text={question.stem || "Question text is not available."} />
      {images.length > 0 && (
        <div className="question-image-wrap" style={{ marginTop: 12 }}>
          {images.map((src, index) => (
            <img
              key={index}
              className="question-image"
              src={src}
              alt={`Question ${question.number} figure ${index + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function ExamScreen({ exam, attempt, onExit, onSubmit }: ExamScreenProps) {
  const [state, setState] = useState<Attempt>(() => ensureAttempt(attempt, exam));
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, Math.floor((attempt.deadline - Date.now()) / 1000)),
  );
  const [showSubmit, setShowSubmit] = useState(false);
  const [notice, setNotice] = useState("");
  const [fullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
  const stateRef = useRef(state);
  const enteredAtRef = useRef(Date.now());
  const submitRef = useRef(false);
  const warnedFiveRef = useRef(false);
  const warnedOneRef = useRef(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      saveAttempt(state).catch((error) => console.warn("Attempt autosave failed", error));
    }, 600);
    return () => window.clearTimeout(id);
  }, [state]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      saveAttempt(stateRef.current).catch((error) => console.warn("Attempt autosave failed", error));
    }, 5000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const onFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => document.removeEventListener("fullscreenchange", onFullscreen);
  }, []);

  useEffect(() => {
    if (remaining <= 300 && remaining > 60 && !warnedFiveRef.current) {
      warnedFiveRef.current = true;
      setNotice("5 minutes remaining.");
    }
    if (remaining <= 60 && remaining > 0 && !warnedOneRef.current) {
      warnedOneRef.current = true;
      setNotice("1 minute remaining. Submit soon.");
    }
  }, [remaining]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(""), 4200);
    return () => window.clearTimeout(id);
  }, [notice]);

  const current =
    exam.questions.find((question) => question.id === state.currentQuestionId) ?? exam.questions[0];
  const sections = exam.sections.length > 0 ? exam.sections : [{ id: "general", name: "General", subject: "General" as const }];
  const currentSectionId = current?.sectionId ?? sections[0].id;
  const sectionQuestions = exam.questions.filter((question) => question.sectionId === currentSectionId);
  const currentResponse = current ? state.responses[current.id] ?? defaultResponse(current.id) : null;
  const answeredCount = exam.questions.filter((question) => {
    const response = state.responses[question.id];
    return (
      Boolean(response?.selectedOptionId) ||
      Boolean(response?.selectedOptionIds?.length) ||
      Boolean(response?.numericalAnswer.trim())
    );
  }).length;
  const markedCount = exam.questions.filter((question) => state.responses[question.id]?.marked).length;

  function addElapsedToCurrent(target: Attempt): Attempt {
    const question = exam.questions.find((item) => item.id === target.currentQuestionId);
    if (!question) return target;
    const elapsed = Math.max(0, Math.floor((Date.now() - enteredAtRef.current) / 1000));
    const response = target.responses[question.id] ?? defaultResponse(question.id);
    return {
      ...target,
      responses: {
        ...target.responses,
        [question.id]: { ...response, timeSpentSec: response.timeSpentSec + elapsed },
      },
    };
  }

  function goTo(questionId: string) {
    if (!current || questionId === current.id) return;
    const next = exam.questions.find((question) => question.id === questionId);
    if (!next) return;
    const now = Date.now();
    setState((previous) => {
      const elapsed = Math.max(0, Math.floor((now - enteredAtRef.current) / 1000));
      const oldResponse = previous.responses[current.id] ?? defaultResponse(current.id);
      const nextResponse = previous.responses[next.id] ?? defaultResponse(next.id);
      return {
        ...previous,
        currentQuestionId: next.id,
        responses: {
          ...previous.responses,
          [current.id]: {
            ...oldResponse,
            timeSpentSec: oldResponse.timeSpentSec + elapsed,
            lastVisitedAt: now,
            status: oldResponse.status === "unvisited" ? "visited" : oldResponse.status,
          },
          [next.id]: {
            ...nextResponse,
            status: nextResponse.status === "unvisited" ? "visited" : nextResponse.status,
            lastVisitedAt: now,
          },
        },
      };
    });
    enteredAtRef.current = now;
  }

  function updateResponse(questionId: string, patch: Partial<AttemptResponse>) {
    setState((previous) => {
      const existing = previous.responses[questionId] ?? defaultResponse(questionId);
      const updated = { ...existing, ...patch, lastVisitedAt: Date.now() };
      updated.status = responseStatus(updated);
      return {
        ...previous,
        responses: { ...previous.responses, [questionId]: updated },
      };
    });
  }

  function selectOption(questionId: string, optionId: string) {
    updateResponse(questionId, { selectedOptionId: optionId, selectedOptionIds: [], numericalAnswer: "" });
  }

  function toggleMultiOption(questionId: string, optionId: string) {
    const existing = state.responses[questionId]?.selectedOptionIds ?? [];
    const next = existing.includes(optionId)
      ? existing.filter((id) => id !== optionId)
      : [...existing, optionId];
    updateResponse(questionId, { selectedOptionId: null, selectedOptionIds: next, numericalAnswer: "" });
  }

  function setNumerical(questionId: string, value: string) {
    updateResponse(questionId, { numericalAnswer: value, selectedOptionId: null, selectedOptionIds: [] });
  }

  function toggleMark() {
    if (!current) return;
    const response = state.responses[current.id] ?? defaultResponse(current.id);
    updateResponse(current.id, { marked: !response.marked });
  }

  function clearResponse() {
    if (!current) return;
    updateResponse(current.id, { selectedOptionId: null, selectedOptionIds: [], numericalAnswer: "" });
  }

  function goRelative(direction: -1 | 1) {
    if (!current) return;
    const index = sectionQuestions.findIndex((question) => question.id === current.id);
    const target = sectionQuestions[index + direction];
    if (target) goTo(target.id);
  }

  function switchSection(sectionId: string) {
    const first = exam.questions.find((question) => question.sectionId === sectionId);
    if (first) goTo(first.id);
  }

  function finalise(auto = false) {
    if (submitRef.current) return;
    submitRef.current = true;
    const now = Date.now();
    const finalState = addElapsedToCurrent(stateRef.current);
    const submitted: Attempt = {
      ...finalState,
      submittedAt: now,
    };
    stateRef.current = submitted;
    saveAttempt(submitted)
      .catch((error) => console.warn("Could not save submitted attempt", error))
      .finally(() => {
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        onSubmit(submitted);
      });
    if (auto) setNotice("Time is up. The test was submitted automatically.");
  }

  useEffect(() => {
    const tick = () => {
      const left = Math.max(0, Math.floor((stateRef.current.deadline - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0 && !submitRef.current) finalise(true);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
    // finalise is intentionally read through the ref-like closure
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (!current) return;
      if (["a", "b", "c", "d"].includes(event.key.toLowerCase()) && current.type === "mcq") {
        selectOption(current.id, event.key.toUpperCase());
      }
      if (event.key === "ArrowRight") goRelative(1);
      if (event.key === "ArrowLeft") goRelative(-1);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      setNotice("Full-screen mode is not available in this window.");
    }
  }

  function exitExam() {
    if (!window.confirm("Leave the test? Your answers and remaining time will be saved.")) return;
    const saved = addElapsedToCurrent(stateRef.current);
    saveAttempt(saved).catch((error) => console.warn("Could not save attempt", error));
    onExit();
  }

  if (!current || !currentResponse) {
    return (
      <div className="exam-shell">
        <div className="empty-state">
          <h3>This paper has no questions.</h3>
          <button className="btn btn-primary" onClick={onExit}>
            Back to home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="exam-shell">
      <header className="exam-header">
        <div className="exam-brand">
          <span className="brand-mark small">JEE</span>
          <span className="exam-title">{exam.title}</span>
        </div>
        <div className="exam-candidate">{state.candidateName || "Candidate"}</div>
        <div className={`exam-timer ${remaining <= 300 ? "warning" : ""}`}>
          <span className="timer-label">Time left</span>
          <strong>{formatClock(remaining)}</strong>
        </div>
        <div className="exam-header-actions">
          <button className="icon-btn" onClick={toggleFullscreen} title="Toggle full screen">
            {fullscreen ? "Window" : "Full screen"}
          </button>
          <button className="icon-btn" onClick={exitExam} title="Save and leave">
            Exit
          </button>
        </div>
      </header>

      <div className="exam-tabs">
        {sections.map((section) => (
          <button
            key={section.id}
            className={`exam-tab ${section.id === currentSectionId ? "active" : ""}`}
            onClick={() => switchSection(section.id)}
          >
            {section.name}
            <span className="tab-count">
              {exam.questions.filter((question) => question.sectionId === section.id).length}
            </span>
          </button>
        ))}
      </div>

      <div className="exam-layout">
        <main className="exam-question-panel">
          <div className="question-heading">
            <span className="question-index">
              Question {current.number}
              <span className="muted small">
                {" "}· {current.type === "mcq" ? "MCQ" : current.type === "multi_mcq" ? "Multi-MCQ" : "Numerical"}
              </span>
            </span>
            <span className={`exam-status-badge status-${currentResponse.status}`}>
              {currentResponse.status.replace("-", " & ")}
            </span>
          </div>

          <QuestionBody question={current} />

          {current.type === "mcq" || current.type === "multi_mcq" ? (
            <div className="exam-options">
              {(current.options.length > 0
                ? current.options
                : ["A", "B", "C", "D"].map((id) => ({ id, text: "", imageDataUrl: null }))
              ).map((option) => {
                const optionId = option.id;
                const selected =
                  current.type === "multi_mcq"
                    ? Boolean(currentResponse.selectedOptionIds?.includes(optionId))
                    : currentResponse.selectedOptionId === optionId;
                return (
                  <button
                    key={optionId}
                    className={`exam-option ${selected ? "selected" : ""}`}
                    onClick={() =>
                      current.type === "multi_mcq"
                        ? toggleMultiOption(current.id, optionId)
                        : selectOption(current.id, optionId)
                    }
                  >
                    <span className="option-letter">{optionId}</span>
                    <span className="option-text">
                      {option.text ? <MathText text={option.text} /> : !option.imageDataUrl ? <span className="muted">Option {optionId}</span> : null}
                      {option.imageDataUrl && (
                        <img
                          className="option-image"
                          src={option.imageDataUrl}
                          alt={`Option ${optionId}`}
                          style={{ display: "block", maxWidth: "100%", maxHeight: 160, marginTop: option.text ? 6 : 0 }}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="numerical-area">
              <label className="field">
                <span>Your answer</span>
                <input
                  className="numerical-input"
                  inputMode="decimal"
                  value={currentResponse.numericalAnswer}
                  placeholder="Enter a number"
                  onChange={(event) => setNumerical(current.id, event.target.value)}
                />
              </label>
              <div className="keypad">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", ".", "-"].map((key) => (
                  <button
                    key={key}
                    className="keypad-key"
                    onClick={() => setNumerical(current.id, currentResponse.numericalAnswer + key)}
                  >
                    {key}
                  </button>
                ))}
                <button
                  className="keypad-key wide"
                  onClick={() => setNumerical(current.id, currentResponse.numericalAnswer.slice(0, -1))}
                >
                  Backspace
                </button>
                <button className="keypad-key wide" onClick={() => setNumerical(current.id, "")}>
                  Clear
                </button>
              </div>
            </div>
          )}

          <div className="exam-footer">
            <div className="footer-left">
              <button className="btn btn-ghost" onClick={() => goRelative(-1)}>
                Previous
              </button>
              <button className="btn btn-ghost" onClick={clearResponse}>
                Clear Response
              </button>
            </div>
            <div className="footer-right">
              <button className="btn btn-mark" onClick={toggleMark}>
                {currentResponse.marked ? "Unmark Review" : "Mark for Review"} & Next
              </button>
              <button className="btn btn-primary" onClick={() => goRelative(1)}>
                Save & Next
              </button>
              <button className="btn btn-submit" onClick={() => setShowSubmit(true)}>
                Submit
              </button>
            </div>
          </div>
        </main>

        <aside className="exam-palette">
          <div className="palette-heading">
            <div>
              <strong>{sections.find((section) => section.id === currentSectionId)?.name ?? "Questions"}</strong>
              <div className="muted small">
                {answeredCount} answered · {markedCount} marked
              </div>
            </div>
            <button className="btn btn-tiny" onClick={() => setShowSubmit(true)}>
              Submit
            </button>
          </div>

          <div className="palette-legend">
            <span><i className="legend-dot legend-answered" /> Answered</span>
            <span><i className="legend-dot legend-visited" /> Not answered</span>
            <span><i className="legend-dot legend-unvisited" /> Not visited</span>
            <span><i className="legend-dot legend-marked" /> Marked</span>
          </div>

          <div className="palette-grid">
            {sectionQuestions.map((question) => {
              const response = state.responses[question.id] ?? defaultResponse(question.id);
              return (
                <button
                  key={question.id}
                  className={`palette-cell status-${response.status} ${question.id === current.id ? "current" : ""}`}
                  onClick={() => goTo(question.id)}
                  title={`Question ${question.number}: ${response.status.replace("-", " & ")}`}
                >
                  {question.number}
                </button>
              );
            })}
          </div>

          <div className="palette-note">
            Answers are saved automatically on this device. The timer does not pause when you leave
            this screen.
          </div>
        </aside>
      </div>

      {notice && <div className="toast">{notice}</div>}

      {showSubmit && (
        <div className="modal-backdrop" onClick={() => setShowSubmit(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <div className="modal-heading">
              <p className="eyebrow">Submit test</p>
              <h2>Are you sure?</h2>
              <p className="muted">You cannot change answers after submitting.</p>
            </div>
            <div className="submit-summary">
              <div><strong>{answeredCount}</strong><span>Answered</span></div>
              <div><strong>{exam.questions.length - answeredCount}</strong><span>Unanswered</span></div>
              <div><strong>{markedCount}</strong><span>Marked</span></div>
            </div>
            <div className="modal-actions">
              <button className="btn btn-ghost" onClick={() => setShowSubmit(false)}>
                Keep working
              </button>
              <button className="btn btn-primary" onClick={() => finalise(false)}>
                Submit test
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
