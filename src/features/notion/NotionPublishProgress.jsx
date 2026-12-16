import { useEffect, useRef, useState } from "react";
import { notionClient } from "./notionClient.js";
import { isUnconfirmed, pageTitleOf } from "./notionTitles.js";

/**
 * Never opens Notion by itself: after a successful save it asks. "Open in Notion" is a real link the person clicks,
 * "Not now" folds the question into a quiet link, so the page stays one click away.
 */
function OpenInNotionPrompt({ url }) {
  const [dismissed, setDismissed] = useState(false);
  if (!url) return null;
  if (dismissed) return <a className="nsv-quiet-link" href={url} target="_blank" rel="noreferrer noopener">Open in Notion</a>;
  return (
    <div className="nsv-ask" role="group" aria-label="Open the Notion page">
      <span className="nsv-ask-text">Open the page in Notion now?</span>
      <span className="nsv-ask-actions">
        <button type="button" className="nsv-btn" onClick={() => setDismissed(true)}>Not now</button>
        <a className="nsv-btn nsv-btn-primary" href={url} target="_blank" rel="noreferrer noopener">Open in Notion</a>
      </span>
    </div>
  );
}

const TERMINAL = new Set(["SUCCESS", "PARTIAL", "FAILED", "PAUSED_AUTH"]);
const STEP_LABELS = {
  queued: "Waiting to start…",
  page: "Preparing the Notion page…",
  markers: "Finding the Sketchizi section…",
  title: "Updating the page title…",
  upload: "Uploading images…",
  clear: "Replacing the previous Sketchizi content…",
  append: "Writing content…",
  complete: "Done",
};

/**
 * Live status of a publishing job (polled). Offers the recovery actions the job allows: reconnect after expired
 * authorization, resume after a failure (from where it stopped, same snapshot), or recreate the Sketchizi section.
 */
export default function NotionPublishProgress({ jobId, onReconnect, onFinished }) {
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const finishedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let timer;
    const controller = new AbortController();
    const poll = async () => {
      try {
        const next = await notionClient.job(jobId, controller.signal);
        if (cancelled) return;
        setJob(next);
        setError("");
        if (TERMINAL.has(next.status)) {
          if (!finishedRef.current) { finishedRef.current = true; onFinished?.(next); }
          return;
        }
      } catch (e) {
        if (cancelled || e?.name === "AbortError") return;
        setError(e.message);
      }
      timer = setTimeout(poll, 1500);
    };
    poll();
    return () => { cancelled = true; clearTimeout(timer); controller.abort(); };
  }, [jobId, tick, onFinished]);

  const resume = async (recreateSection = false) => {
    setBusy(true);
    try {
      finishedRef.current = false;
      setJob(await notionClient.resume(jobId, { recreateSection }));
      setTick((t) => t + 1);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!job) return <div className="notion-section"><div className="notion-progress"><div style={{ width: "4%" }} /></div><span className="notion-muted">{error || "Starting…"}</span></div>;
  const percent = job.status === "SUCCESS" || job.status === "PARTIAL" ? 100 : Math.max(4, job.percent || 0);
  const retrying = job.status === "QUEUED" && job.errorCode;
  return (
    <div className="notion-section" aria-live="polite">
      <div className="notion-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><div style={{ width: `${percent}%` }} /></div>
      {(job.status === "QUEUED" || job.status === "RUNNING") && (
        <span className="notion-muted">{retrying ? `${job.errorMessage} (attempt ${job.attempts + 1})` : STEP_LABELS[job.step] || "Publishing…"} {job.totalSteps ? `· step ${job.currentStep} of ${job.totalSteps}` : ""}</span>
      )}
      {job.status === "SUCCESS" && (
        <div className="notion-alert is-ok"><strong>Published to Notion</strong>Version {job.documentVersion} of “{pageTitleOf(job, "the document")}” is live.</div>
      )}
      {job.status === "SUCCESS" && <OpenInNotionPrompt url={job.notionPageUrl} />}
      {job.status === "PARTIAL" && (
        <div className="notion-alert is-warn"><strong>Published, with some images left out</strong>
          <ul style={{ margin: "4px 0", paddingLeft: 18 }}>{(job.publishWarnings || []).map((w, i) => <li key={i}>{w.message}</li>)}</ul>
          <div style={{ marginTop: 6 }}><button type="button" className="notion-btn is-small" onClick={() => resume(false)} disabled={busy}>Try the images again</button></div>
        </div>
      )}
      {job.status === "PARTIAL" && <OpenInNotionPrompt url={job.notionPageUrl} />}
      {job.status === "PAUSED_AUTH" && (
        <div className="notion-alert is-warn" role="alert"><strong>Publishing paused</strong>{job.errorMessage}
          <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
            <button type="button" className="notion-btn is-small is-primary" onClick={() => onReconnect?.(job)} disabled={busy}>Reconnect Notion</button>
            <button type="button" className="notion-btn is-small" onClick={() => resume(false)} disabled={busy}>Try again</button>
          </div>
        </div>
      )}
      {job.status === "FAILED" && (
        <div className={`notion-alert ${isUnconfirmed(job.errorCode) ? "is-warn" : "is-error"}`} role="alert">
          <strong>{isUnconfirmed(job.errorCode) ? "Published, but not confirmed" : "Publishing stopped"}</strong>{job.errorMessage}
          {job.resumable && (
            <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
              {!job.canRecreateSection && <button type="button" className="notion-btn is-small is-primary" onClick={() => resume(false)} disabled={busy}>Resume</button>}
              {job.canRecreateSection && <>
                <button type="button" className="notion-btn is-small" onClick={() => resume(false)} disabled={busy}>I restored the markers — retry</button>
                <button type="button" className="notion-btn is-small is-primary" onClick={() => resume(true)} disabled={busy} title="Adds a new Sketchizi section at the end of the page. Nothing in the page is deleted.">Recreate section at end of page</button>
              </>}
            </div>
          )}
          {job.notionPageUrl && <div style={{ marginTop: 6 }}><a href={job.notionPageUrl} target="_blank" rel="noreferrer noopener">Open the page in Notion</a></div>}
        </div>
      )}
      {error && <span className="notion-muted" role="status">{error}</span>}
    </div>
  );
}
