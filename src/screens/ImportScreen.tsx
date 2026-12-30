import { useRef, useState } from "react";
import type { AppSettings, Exam } from "../types";
import { parseQuestionZip } from "../lib/zipImport";

interface ImportScreenProps {
  settings: AppSettings;
  onCancel: () => void;
  onImported: (exam: Exam) => void;
  onSettings: () => void;
}

const DIFFICULTY_PRESETS = [
  { id: "easy", label: "Easy", hours: 3, durationSec: 3 * 60 * 60, note: "3 hours" },
  { id: "moderate", label: "Moderate", hours: 2, durationSec: 2 * 60 * 60, note: "2 hours" },
  { id: "difficult", label: "Difficult", hours: 1, durationSec: 1 * 60 * 60, note: "1 hour" },
] as const;

type DifficultyId = (typeof DIFFICULTY_PRESETS)[number]["id"];

export function ImportScreen({ onCancel, onImported, onSettings }: ImportScreenProps) {
  const [zipFile, setZipFile] = useState<File | null>(null);
  const [difficulty, setDifficulty] = useState<DifficultyId>("easy");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const zipInput = useRef<HTMLInputElement>(null);

  async function analyse() {
    if (!zipFile) {
      setError("Choose a question paper ZIP file first.");
      return;
    }
    setBusy(true);
    setError("");
    setWarnings([]);
    try {
      setProgress("Reading ZIP archive");
      const buffer = await zipFile.arrayBuffer();
      const result = await parseQuestionZip(buffer, zipFile.name);
      if (result.exam.questions.length === 0) {
        throw new Error("No questions were found in questions.json.");
      }
      const preset = DIFFICULTY_PRESETS.find((p) => p.id === difficulty) ?? DIFFICULTY_PRESETS[0];
      const examWithTimer: Exam = { ...result.exam, durationSec: preset.durationSec };
      setWarnings(result.warnings);
      setProgress("Starting test");
      onImported(examWithTimer);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not read the ZIP paper.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  return (
    <div className="app-shell page-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">JEE</div>
          <div>
            <div className="brand-title">Main Simulator</div>
            <div className="brand-subtitle">Import paper</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={onSettings}>
            Settings
          </button>
          <button className="btn btn-ghost" onClick={onCancel}>
            Back
          </button>
        </div>
      </header>

      <main className="page-main narrow">
        <div className="page-heading">
          <p className="eyebrow">Ready to begin</p>
          <h1>Import a question paper ZIP</h1>
          <p className="muted">
            Select a paper archive matching schema 1.0 (<code>questions.json</code> at the root
            and figures in <code>images/*.png</code>). Answers, LaTeX math, and images are loaded
            directly from the ZIP in memory.
          </p>
        </div>

        <section className="panel">
          <div className="panel-title-row">
            <h2>Question paper archive</h2>
            <span className="required-pill">Required</span>
          </div>
          <button className="drop-zone" onClick={() => zipInput.current?.click()}>
            <span className="drop-icon">ZIP</span>
            <strong>{zipFile ? zipFile.name : "Choose the question paper ZIP"}</strong>
            <span className="muted small">
              {zipFile
                ? `${(zipFile.size / 1024).toFixed(0)} KB`
                : "ZIP · schema 1.0 (questions.json + images/*.png)"}
            </span>
          </button>
          <input
            ref={zipInput}
            className="visually-hidden"
            type="file"
            accept=".zip,application/zip"
            onChange={(event) => {
              setZipFile(event.target.files?.[0] ?? null);
              setError("");
            }}
          />
        </section>

        <section className="panel" style={{ marginTop: 16 }}>
          <div className="panel-title-row">
            <h2>Select difficulty &amp; timer</h2>
            <span className="optional-pill">Required</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 12, marginTop: 12 }}>
            {DIFFICULTY_PRESETS.map((preset) => {
              const active = difficulty === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setDifficulty(preset.id)}
                  style={{
                    padding: "14px 16px",
                    borderRadius: 10,
                    border: active ? "2px solid #2563eb" : "1px solid #d1d5db",
                    background: active ? "#eff6ff" : "#ffffff",
                    color: active ? "#1d4ed8" : "#111827",
                    cursor: "pointer",
                    textAlign: "left",
                    transition: "all 120ms ease",
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{preset.label}</div>
                  <div style={{ fontSize: 13, opacity: 0.8, marginTop: 4 }}>{preset.note}</div>
                </button>
              );
            })}
          </div>
        </section>

        <div className="info-strip">
          <div>
            <strong>Offline ZIP import.</strong> No PDF parsing or API key is needed. Any warnings
            from <code>questions.json</code> will appear in the editor review screen and are hidden
            from students during the exam.
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}
        {warnings.length > 0 && (
          <div className="alert alert-warning">
            <strong>Import notes</strong>
            <ul>
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        )}

        {busy && (
          <div className="progress-panel">
            <div className="spinner" />
            <div>
              <strong>{progress || "Working"}</strong>
              <div className="muted small">Loading questions and embedded images…</div>
            </div>
          </div>
        )}

        <div className="page-actions">
          <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary btn-large" onClick={analyse} disabled={busy || !zipFile}>
            {busy ? "Loading ZIP…" : "Start test"}
          </button>
        </div>
      </main>
    </div>
  );
}
