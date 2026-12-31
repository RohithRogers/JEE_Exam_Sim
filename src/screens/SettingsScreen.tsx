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
