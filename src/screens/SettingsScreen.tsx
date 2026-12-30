import { useEffect, useState } from "react";
import type { AppSettings } from "../types";
import { DEFAULT_SETTINGS } from "../types";
import { getDataDirLabel, saveSettings } from "../lib/storage";

interface SettingsScreenProps {
  settings: AppSettings;
  onSave: (settings: AppSettings) => void;
  onBack: () => void;
}

export function SettingsScreen({ settings, onSave, onBack }: SettingsScreenProps) {
  const [draft, setDraft] = useState<AppSettings>({ ...DEFAULT_SETTINGS, ...settings });
  const [dataDir, setDataDir] = useState("Loading…");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    getDataDirLabel().then(setDataDir).catch(() => setDataDir("Application data folder"));
  }, []);

  async function persist() {
    setError("");
    try {
      await saveSettings(draft);
      onSave(draft);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2500);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save settings.");
    }
  }

  return (
    <div className="app-shell page-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">JEE</div>
          <div>
            <div className="brand-title">Settings</div>
            <div className="brand-subtitle">Local preferences</div>
          </div>
        </div>
        <div className="header-actions">
          <button className="btn btn-ghost" onClick={onBack}>
            Back
          </button>
          <button className="btn btn-primary" onClick={persist}>
            Save settings
          </button>
        </div>
      </header>

      <main className="page-main narrow">
        <section className="panel">
          <div className="panel-title-row">
            <h2>Candidate</h2>
          </div>
          <label className="field">
            <span>Name shown during the test</span>
            <input
              value={draft.candidateName}
              placeholder="Your name"
              onChange={(event) => setDraft((previous) => ({ ...previous, candidateName: event.target.value }))}
            />
          </label>
        </section>

        <section className="panel">
          <div className="panel-title-row">
            <div>
              <h2>AI extraction (Hugging Face)</h2>
              <p className="muted small">
                Turns every question page into structured text with a vision-language model. The
                token is stored locally on this computer.
              </p>
            </div>
          </div>
          <label className="ai-toggle settings-toggle">
            <input
              type="checkbox"
              checked={draft.aiAutoExtract}
              onChange={(event) =>
                setDraft((previous) => ({ ...previous, aiAutoExtract: event.target.checked }))
              }
            />
            Use AI automatically when a token is configured
          </label>
          <div className="settings-grid">
            <label className="field field-wide">
              <span>Hugging Face token</span>
              <input
                type="password"
                value={draft.aiApiKey}
                placeholder="hf_…"
                autoComplete="off"
                onChange={(event) => setDraft((previous) => ({ ...previous, aiApiKey: event.target.value }))}
              />
            </label>
            <label className="field">
              <span>Vision-language model</span>
              <input
                value={draft.aiModel}
                list="hf-vision-models"
                placeholder="Qwen/Qwen3-VL-8B-Instruct"
                onChange={(event) => setDraft((previous) => ({ ...previous, aiModel: event.target.value }))}
              />
              <datalist id="hf-vision-models">
                <option value="Qwen/Qwen3-VL-8B-Instruct" />
                <option value="Qwen/Qwen3-VL-30B-A3B-Instruct" />
                <option value="Qwen/Qwen2.5-VL-72B-Instruct" />
              </datalist>
            </label>
            <label className="field">
              <span>API base URL</span>
              <input
                value={draft.aiBaseUrl}
                placeholder="https://router.huggingface.co/v1"
                onChange={(event) => setDraft((previous) => ({ ...previous, aiBaseUrl: event.target.value }))}
              />
            </label>
          </div>
          <div className="info-strip compact">
            Create a token with <strong>Make calls to Inference Providers</strong> permission at{" "}
            <a href="https://huggingface.co/settings/tokens" target="_blank" rel="noreferrer">
              huggingface.co/settings/tokens
            </a>
            . AI extraction sends PDF page images to Hugging Face and uses your inference credits.
            The per-question “AI assist” action in Review uses the same model. Without a token, the
            app still reads digital text and keeps source-image questions offline.
          </div>
        </section>

        <section className="panel">
          <div className="panel-title-row">
            <h2>Data</h2>
          </div>
          <div className="data-path">
            <span className="muted small">Papers and attempts are stored here</span>
            <code>{dataDir}</code>
          </div>
          <p className="muted small">
            The desktop build keeps a portable <code>JEEQuestionsData</code> folder next to the
            executable when that folder is writable. Otherwise it uses the normal Windows app-data
            folder. Back up that folder to keep your papers.
          </p>
        </section>

        {saved && <div className="alert alert-success">Settings saved.</div>}
        {error && <div className="alert alert-error">{error}</div>}

        <div className="page-actions">
          <button className="btn btn-ghost" onClick={onBack}>
            Back
          </button>
          <button className="btn btn-primary" onClick={persist}>
            Save settings
          </button>
        </div>
      </main>
    </div>
  );
}
