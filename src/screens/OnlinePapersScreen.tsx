import { useEffect, useState } from "react";
import type { Exam } from "../types";
import { parseQuestionZip } from "../lib/zipImport";

const DEFAULT_CATALOG_URL =
  "https://raw.githubusercontent.com/RohithRogers/JEE_Exam_Sim/main/papers/index.json";

interface OnlinePaperEntry {
  id: string;
  title: string;
  description?: string;
  url: string;
  questions?: number;
  duration_minutes?: number;
}

interface PaperCatalog {
  schema_version?: string;
  papers: OnlinePaperEntry[];
}

interface OnlinePapersScreenProps {
  onBack: () => void;
  onDownloaded: (exam: Exam) => void;
}

export function OnlinePapersScreen({ onBack, onDownloaded }: OnlinePapersScreenProps) {
  const [catalogUrl, setCatalogUrl] = useState(DEFAULT_CATALOG_URL);
  const [papers, setPapers] = useState<OnlinePaperEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function fetchCatalog(url: string) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Could not load paper catalog.`);
      }
      const data = (await response.json()) as PaperCatalog;
      if (!Array.isArray(data.papers)) {
        throw new Error("Invalid catalog format: expected a 'papers' array.");
      }
      setPapers(data.papers);
    } catch (caught) {
      setPapers([]);
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not reach the online paper catalog. Check your internet connection.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchCatalog(DEFAULT_CATALOG_URL);
  }, []);

  async function downloadPaper(paper: OnlinePaperEntry) {
    setDownloadingId(paper.id);
    setError("");
    try {
      const response = await fetch(paper.url, { cache: "no-store" });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Failed to download ${paper.title}.`);
      }
      const buffer = await response.arrayBuffer();
      const fileName = paper.url.split("/").pop() || `${paper.id}.zip`;
      const result = await parseQuestionZip(buffer, fileName);
      if (result.exam.questions.length === 0) {
        throw new Error("Downloaded ZIP contains no questions.");
      }
      onDownloaded(result.exam);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : `Could not download or parse "${paper.title}".`,
      );
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="app-shell page-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">JEE</div>
          <div>
            <div className="brand-title">Online Papers</div>
            <div className="brand-subtitle">Download from GitHub</div>
          </div>
        </div>
        <div className="header-actions">
          <button
            className="btn btn-ghost"
            onClick={() => void fetchCatalog(catalogUrl)}
            disabled={loading}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button className="btn btn-ghost" onClick={onBack}>
            Back
          </button>
        </div>
      </header>

      <main className="page-main narrow">
        <div className="page-heading">
          <p className="eyebrow">Question bank</p>
          <h1>Download question papers</h1>
          <p className="muted">
            Browse papers published online. Once downloaded, papers are saved locally so you can
            attempt them offline anytime.
          </p>
        </div>

        <section className="panel" style={{ marginBottom: 16 }}>
          <div className="panel-title-row">
            <h2>Catalog URL</h2>
            <span className="optional-pill">GitHub</span>
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            <input
              style={{ flex: 1 }}
              value={catalogUrl}
              onChange={(event) => setCatalogUrl(event.target.value)}
              placeholder="https://raw.githubusercontent.com/.../papers/index.json"
            />
            <button
              className="btn btn-ghost"
              onClick={() => void fetchCatalog(catalogUrl)}
              disabled={loading}
            >
              Load
            </button>
          </div>
        </section>

        {error && <div className="alert alert-error">{error}</div>}

        {loading && (
          <div className="progress-panel">
            <div className="spinner" />
            <div>
              <strong>Loading online catalog…</strong>
            </div>
          </div>
        )}

        {!loading && papers.length === 0 && !error && (
          <div className="empty-state compact">
            <h3>No papers listed yet</h3>
            <p className="muted small">
              Add entries to <code>papers/index.json</code> in your GitHub repository.
            </p>
          </div>
        )}

        <div className="card-grid">
          {papers.map((paper) => {
            const isDownloading = downloadingId === paper.id;
            return (
              <article className="paper-card" key={paper.id}>
                <div className="paper-card-top">
                  <span className="status-pill">
                    {paper.questions ? `${paper.questions} Qs` : "ZIP"}
                  </span>
                  {paper.duration_minutes ? (
                    <span className="muted small">{paper.duration_minutes} min</span>
                  ) : null}
                </div>
                <h3>{paper.title}</h3>
                {paper.description && <p className="muted small">{paper.description}</p>}
                <div className="card-actions">
                  <button
                    className="btn btn-primary"
                    onClick={() => void downloadPaper(paper)}
                    disabled={downloadingId !== null}
                  >
                    {isDownloading ? "Downloading…" : "Download & Start"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}
