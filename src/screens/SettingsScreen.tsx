import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { AppSettings } from "../types";
import { DEFAULT_SETTINGS } from "../types";
import { getDataDirLabel, isTauri, saveSettings } from "../lib/storage";

interface UpdateInfo {
  available: boolean;
  version?: string;
  body?: string;
  rid?: number;
}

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
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateMessage, setUpdateMessage] = useState("");
  const [availableUpdate, setAvailableUpdate] = useState<UpdateInfo | null>(null);

  async function checkForUpdates() {
    setUpdateMessage("");
    setAvailableUpdate(null);
    if (!isTauri()) {
      setUpdateMessage("Updates are only available in the Windows desktop app.");
      return;
    }
    setCheckingUpdate(true);
    try {
      const result = await invoke<UpdateInfo | null>("plugin:updater|check");
      if (result && result.version) {
        setAvailableUpdate({ ...result, available: true });
        setUpdateMessage(`Version ${result.version} is available.`);
      } else {
        setUpdateMessage("You are already on the latest version.");
      }
    } catch (caught) {
      setUpdateMessage(
        `Could not check for updates (offline or updater key not configured): ${
          caught instanceof Error ? caught.message : String(caught)
        }`,
      );
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function installUpdate() {
    if (!availableUpdate?.rid) return;
    setInstallingUpdate(true);
    setUpdateMessage("Downloading and installing update…");
    try {
      await invoke("plugin:updater|download_and_install", {
        rid: availableUpdate.rid,
        onEvent: () => undefined,
      });
      setUpdateMessage("Update installed! Please close and reopen the app to use the new version.");
      setAvailableUpdate(null);
    } catch (caught) {
      setUpdateMessage(
        `Update failed: ${caught instanceof Error ? caught.message : String(caught)}`,
      );
    } finally {
      setInstallingUpdate(false);
    }
  }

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
            <h2>Updates</h2>
            <span className="optional-pill">Optional · Manual</span>
          </div>
          <p className="muted small">
            Updates are never installed automatically. Check when online and choose whether to
            install a new version from GitHub Releases.
          </p>
          <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void checkForUpdates()}
              disabled={checkingUpdate || installingUpdate}
            >
              {checkingUpdate ? "Checking…" : "Check for updates"}
            </button>
            {availableUpdate?.available && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void installUpdate()}
                disabled={installingUpdate}
              >
                {installingUpdate ? "Installing…" : `Install v${availableUpdate.version}`}
              </button>
            )}
          </div>
          {updateMessage && (
            <div className="muted small" style={{ marginTop: 10 }}>
              {updateMessage}
            </div>
          )}
          {availableUpdate?.body && (
            <div
              className="info-strip compact"
              style={{ marginTop: 10, whiteSpace: "pre-wrap" }}
            >
              {availableUpdate.body}
            </div>
          )}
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
