import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCollaborationDisplayName, saveCollaborationDisplayName } from "../../collaboration.js";
import { closeOnEscape } from "../../features/hud/popoverEscape.js";
import { focusVisibleCanvas } from "../../features/canvas/presetShapeInsertion.js";
import { MAX_COMMENT_LENGTH, anchorAt, commentThreads, timeAgo } from "../../features/comments/commentModel.js";
import { addComment, deleteMessage, deleteThread, setThreadResolved } from "../../features/comments/commentScene.js";
import { useClickToPlace } from "./useClickToPlace.js";
import "../../styles/comments.css";

const COMMENT_TOOL_ID = "commentpin";
const CARD_WIDTH = 296;
const PIN_SIZE = 30;
const COLORS = ["#6d4bc3", "#1c6fb8", "#0b7285", "#2b7a3f", "#b35309", "#c2255c"];
const colorOf = (name) => COLORS[[...name].reduce((sum, char) => sum + char.codePointAt(0), 0) % COLORS.length];
const initialOf = (name) => ([...name.trim()][0] || "?").toUpperCase();

/** Marks this browser's own messages, so they can be deleted here. */
function authorId() {
  const key = "sketchizi-comment-author";
  try {
    const saved = localStorage.getItem(key) || crypto.randomUUID();
    localStorage.setItem(key, saved);
    return saved;
  } catch { return "local"; }
}
/** The name used for live collaboration. Comments are kept in the file, so an address is cut to the part before the @. */
const savedName = () => getCollaborationDisplayName().split("@")[0].trim();

function Avatar({ name }) {
  return <span className="sk-comment-avatar" style={{ background: colorOf(name) }} aria-hidden="true">{initialOf(name)}</span>;
}

function Composer({ placeholder, action, onSend }) {
  const [text, setText] = useState("");
  const [name, setName] = useState(savedName);
  const [askName] = useState(() => !savedName());
  const fieldRef = useRef(null);
  useEffect(() => { fieldRef.current?.focus({ preventScroll: true }); }, []);
  const send = () => {
    if (!text.trim()) return;
    if (askName && name.trim()) saveCollaborationDisplayName(name);
    onSend({ text, author: name.trim() || "Guest", authorId: authorId() });
    setText("");
  };
  return (
    <form className="sk-comment-composer" onSubmit={(event) => { event.preventDefault(); send(); }}>
      <textarea
        ref={fieldRef} rows={2} value={text} maxLength={MAX_COMMENT_LENGTH} placeholder={placeholder} aria-label={placeholder}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(); } }}
      />
      <div className="sk-comment-composer-row">
        {askName ? <input value={name} maxLength={40} placeholder="Your name" aria-label="Your name" onChange={(event) => setName(event.target.value)} /> : <span className="sk-comment-as">as {name}</span>}
        <button type="submit" className="is-primary" disabled={!text.trim()}>{action}</button>
      </div>
    </form>
  );
}

function Thread({ thread, canEdit, api, onClose }) {
  const [confirming, setConfirming] = useState(false);
  const [me] = useState(authorId);
  return (
    <>
      <header className="sk-comment-head">
        <strong>{thread.resolved ? "Resolved" : "Comment"}</strong>
        {canEdit && (confirming
          ? <button type="button" className="is-danger" onClick={() => { deleteThread(api, thread.id); onClose(); }}>Delete for everyone</button>
          : <>
            <button type="button" onClick={() => { setThreadResolved(api, thread.elementId, !thread.resolved); if (!thread.resolved) onClose(); }}>{thread.resolved ? "Reopen" : "Resolve"}</button>
            <button type="button" onClick={() => setConfirming(true)}>Delete</button>
          </>)}
        <button type="button" className="is-icon" aria-label="Close comment" onClick={onClose}>×</button>
      </header>
      <ol className="sk-comment-list">
        {thread.messages.map((message) => (
          <li key={message.elementId}>
            <Avatar name={message.author || "Guest"} />
            <div>
              <p className="sk-comment-meta"><strong>{message.author || "Guest"}</strong> {timeAgo(message.at)}
                {canEdit && !message.root && message.authorId === me && <button type="button" onClick={() => deleteMessage(api, message.elementId)}>Delete</button>}
              </p>
              <p className="sk-comment-text">{message.text}</p>
            </div>
          </li>
        ))}
      </ol>
      {canEdit && !thread.resolved && <Composer placeholder="Reply" action="Reply" onSend={(message) => addComment(api, { x: thread.x, y: thread.y, threadId: thread.id, ...message })} />}
    </>
  );
}

/** Comment tool: click the canvas, write, send. Pins keep their size at every zoom and follow the thing they were put on. */
export default function CommentLayer({ apiRef, canvasRootRef, canvasRevision = 0, canEdit = true }) {
  const layerRef = useRef(null);
  const [draft, setDraft] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [showResolved, setShowResolved] = useState(false);
  const api = apiRef.current;

  const [armed, disarm] = useClickToPlace({
    toolId: COMMENT_TOOL_ID, apiRef, canvasRootRef, canvasRevision, enabled: canEdit,
    onPlace: (point) => { setOpenId(null); setDraft({ ...point, anchor: anchorAt(apiRef.current.getSceneElements(), point) }); },
  });

  const elements = api?.getSceneElements?.();
  const threads = useMemo(() => commentThreads(elements), [elements, canvasRevision]);
  const open = threads.filter((thread) => !thread.resolved);
  const current = threads.find((thread) => thread.id === openId) || null;
  const visible = threads.filter((thread) => !thread.resolved || showResolved || thread.id === openId);

  const close = useCallback(() => {
    setDraft(null);
    setOpenId(null);
    // The canvas takes the keyboard back, or Ctrl+Z and Delete would do nothing.
    requestAnimationFrame(() => { if (!document.activeElement || document.activeElement === document.body) focusVisibleCanvas(); });
  }, []);
  const hasCard = Boolean(draft || current);
  useEffect(() => {
    if (!hasCard) return undefined;
    // Handles and size labels of a selected shape would lie over the card.
    apiRef.current?.updateScene?.({ appState: { selectedElementIds: {}, selectedGroupIds: {} }, captureUpdate: "NEVER" });
    const releaseEscape = closeOnEscape(close);
    // A press on the canvas closes an open thread. A comment being written stays until it is sent or cancelled.
    const onPointerDown = (event) => {
      if (layerRef.current?.contains(event.target) || !canvasRootRef.current?.contains(event.target)) return;
      const field = layerRef.current?.querySelector(".sk-comment-card textarea");
      if (!field?.value.trim()) close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => { releaseEscape(); document.removeEventListener("pointerdown", onPointerDown, true); };
  }, [hasCard, close, apiRef, canvasRootRef]);
  useEffect(() => { if (armed) close(); }, [armed, close]);

  const state = api?.getAppState?.();
  const rect = layerRef.current?.getBoundingClientRect();
  const zoom = Number(state?.zoom?.value) || 1;
  const toLayer = ({ x, y }) => ({ left: (x + state.scrollX) * zoom + state.offsetLeft - rect.left, top: (y + state.scrollY) * zoom + state.offsetTop - rect.top });
  const showNext = () => {
    const next = open[(open.findIndex((thread) => thread.id === openId) + 1) % open.length];
    disarm();
    setDraft(null);
    setOpenId(next.id);
    api.updateScene({ appState: { scrollX: state.width / 2 / zoom - next.x, scrollY: state.height / 2 / zoom - next.y }, captureUpdate: "NEVER" });
  };
  const resolvedCount = threads.length - open.length;

  let card = null;
  if (state && rect && hasCard) {
    const at = toLayer(draft || current);
    const width = Math.min(CARD_WIDTH, rect.width - 24);
    const right = at.left + PIN_SIZE + 8;
    const left = Math.max(12, right + width + 12 <= rect.width ? right : Math.min(at.left - width - 10, rect.width - width - 12));
    // Without room beside the pin (phones) the card goes under or over it. Below the middle it grows upwards.
    const covers = left < at.left + PIN_SIZE && left + width > at.left;
    const below = at.top < rect.height / 2;
    const top = Math.max(64, covers ? at.top + 8 : at.top - PIN_SIZE);
    const bottom = Math.max(84, rect.height - at.top + (covers ? PIN_SIZE + 8 : 0));
    const vertical = below ? { top, maxHeight: rect.height - top - 84 } : { bottom, maxHeight: rect.height - bottom - 64 };
    card = (
      <section key={draft ? "new" : current.id} className="sk-comment-card" role="dialog" aria-label={draft ? "New comment" : "Comment"} style={{ left, width, ...vertical }}>
        {draft
          ? <Composer placeholder="Write a comment" action="Comment" onSend={(message) => { const id = addComment(api, { ...draft, root: true, ...message }); setDraft(null); setOpenId(id); }} />
          : <Thread thread={current} canEdit={canEdit} api={api} onClose={close} />}
      </section>
    );
  }

  return (
    <div ref={layerRef} className="sk-comment-layer" onKeyDown={(event) => event.stopPropagation()}>
      {state && rect && visible.map((thread) => {
        const { left, top } = toLayer(thread);
        if (left < -PIN_SIZE || top < 0 || left > rect.width || top > rect.height + PIN_SIZE) return null;
        const [first] = thread.messages;
        const author = first.author || "Guest";
        return (
          <button
            key={thread.id} type="button" title={first.text.slice(0, 120)}
            className={`sk-comment-pin${thread.id === openId ? " is-open" : ""}${thread.resolved ? " is-resolved" : ""}`}
            style={{ left, top, "--pin": colorOf(author) }}
            aria-label={`Comment by ${author}: ${first.text.slice(0, 80)}`} aria-expanded={thread.id === openId}
            onClick={() => { setDraft(null); setOpenId(thread.id === openId ? null : thread.id); }}
          >
            {thread.resolved ? "✓" : initialOf(author)}
            {thread.messages.length > 1 && <span className="sk-comment-count">{thread.messages.length}</span>}
          </button>
        );
      })}
      {draft && state && rect && <span className="sk-comment-pin is-open is-draft" style={toLayer(draft)} aria-hidden="true">+</span>}
      {card}
      {(armed || showResolved) && (
        <div className="sk-comment-bar" role="toolbar" aria-label="Comments">
          <span>{armed ? "Click where the comment belongs" : `${open.length} open`}</span>
          {open.length > 0 && <button type="button" onClick={showNext}>Next of {open.length}</button>}
          {(resolvedCount > 0 || showResolved) && <button type="button" aria-pressed={showResolved} onClick={() => { disarm(); setShowResolved(!showResolved); }}>{showResolved ? "Hide resolved" : `Show resolved (${resolvedCount})`}</button>}
        </div>
      )}
    </div>
  );
}
