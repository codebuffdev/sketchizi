import useOnePanel from "../../features/navigation/onePanel.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import SessionChat from "../session/SessionChat.jsx";
import SessionControls from "../session/SessionControls.jsx";
import SessionPeople from "../session/SessionPeople.jsx";
import FollowBanner from "../session/FollowBanner.jsx";
import { findNewUnreadChatMessages, removeReadChatMessageIds } from "../../chatProtocol.js";
import { allocateSessionLabel, clearRecoveredDraft, createRecoveredSession, getRecoveredDraftHistory, getRecoveredSessions, updateRecoveredDraft, updateRecoveredDraftHistory } from "../../features/collaboration/recoveredDrafts.js";

function getRoomIdentity(link, roomId, sessionName) {
  const path = String(link || "").match(/\/collab\/([^/?#]+)/)?.[1];
  return path || roomId || `session-${String(sessionName || "collaboration").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`;
}
function formatEndedAt(timestamp) {
  return new Date(timestamp).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}
export default function CollaborationUI({
  open, setOpen, mode, status, hostRecovery = null, draftName, setDraftName, displayName, setDisplayName, sessionName, link, participants = [], selfId, error,
  createCollaboration, connectCollaboration, roomId, role, permission, requestState, requests = [], onRequestEditAccess, onDecideEditRequest, onRevokeEditAccess, onRemoveParticipant, onLeaveOrEnd, showToast, collaborationCreationState, collaborationJoinState = "idle",
  chatMessages = [], chatError = "", sendChatMessage = () => false, onTyping = () => {}, slot = null, follow, canFollow = true,
}) {
  const [panel, setPanel] = useState(""); // "people", "chat" or none
  const chatOpen = panel === "chat";
  useOnePanel("room", Boolean(panel), () => setPanel(""), panel === "chat"); // the chat stays open while you draw
  const [recipient, setRecipient] = useState("everyone"); // or "host", or for the host one person's id
  const [draft, setDraft] = useState("");
  const [unreadIds, setUnreadIds] = useState(() => new Set());
  const [recoverySessions, setRecoverySessions] = useState(() => getRecoveredSessions());
  const [recoveryView, setRecoveryView] = useState(null);
  const [recoverySessionId, setRecoverySessionId] = useState(null);
  const [recoveryDraftId, setRecoveryDraftId] = useState(null);
  const [editorText, setEditorText] = useState("");
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [clearConfirmation, setClearConfirmation] = useState(false);
  const [lifecycleConfirmation, setLifecycleConfirmation] = useState(false);
  const [draftNotice, setDraftNotice] = useState("");
  const [clockNow, setClockNow] = useState(Date.now());
  const hostDeadlineRef = useRef(null);
  const messagesRef = useRef(null);
  const atBottomRef = useRef(true);
  const previousMessageIdsRef = useRef(null);
  const previousRoleRef = useRef(null);
  const activeSessionRef = useRef(null);
  const groupRef = useRef(null);

  const refreshRecovery = useCallback(() => setRecoverySessions(getRecoveredSessions()), []);
  useEffect(() => {
    const showPeople = () => setPanel("people");
    window.addEventListener("sketchizi:show-session-people", showPeople);
    return () => window.removeEventListener("sketchizi:show-session-people", showPeople);
  }, []);
  useEffect(() => {
    if (role === "host" && status === "reconnecting") {
      if (!hostDeadlineRef.current) hostDeadlineRef.current = Date.now() + 60000;
    } else if (status === "connected" || !role) hostDeadlineRef.current = null;
  }, [role, status]);
  useEffect(() => {
    if (!(hostRecovery?.state === "recovering" || (role === "host" && status === "reconnecting"))) return undefined;
    const timer = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [hostRecovery?.state, role, status]);

  useEffect(() => {
    const ids = new Set((chatMessages || []).map((message) => message.id));
    if (previousMessageIdsRef.current === null) { previousMessageIdsRef.current = ids; return; }
    const added = findNewUnreadChatMessages(chatMessages, previousMessageIdsRef.current, selfId);
    if (added.length && (!chatOpen || !atBottomRef.current)) setUnreadIds((current) => new Set([...current, ...added.map((message) => message.id)]));
    if (chatOpen && atBottomRef.current) setUnreadIds(new Set());
    previousMessageIdsRef.current = ids;
  }, [chatMessages, selfId, chatOpen]);
  useEffect(() => {
    if (!chatOpen || !atBottomRef.current) return;
    const node = messagesRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [chatOpen, chatMessages]);
  useEffect(() => {
    const container = messagesRef.current;
    if (!chatOpen || !container || unreadIds.size === 0 || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver((entries) => {
      const readIds = entries.filter((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.6).map((entry) => entry.target.getAttribute("data-chat-message-id")).filter(Boolean);
      if (readIds.length) setUnreadIds((current) => removeReadChatMessageIds(current, readIds));
    }, { root: container, threshold: [0.6] });
    container.querySelectorAll("[data-chat-message-id]").forEach((node) => { if (unreadIds.has(node.getAttribute("data-chat-message-id"))) observer.observe(node); });
    return () => observer.disconnect();
  }, [chatOpen, chatMessages, unreadIds]);

  useEffect(() => {
    if (role) {
      if (!activeSessionRef.current || activeSessionRef.current.id !== getRoomIdentity(link, roomId, sessionName)) {
        const label = allocateSessionLabel(sessionName && sessionName !== "Collaboration" ? sessionName : "");
        activeSessionRef.current = { id: getRoomIdentity(link, roomId, sessionName), name: label, link: link || "", startedAt: Date.now() };
      } else if (sessionName && sessionName !== "Collaboration") {
        activeSessionRef.current.name = sessionName;
      }
    } else if (previousRoleRef.current && activeSessionRef.current) {
      const session = activeSessionRef.current;
      if (draft.trim()) {
        createRecoveredSession({ id: session.id, name: session.name, endedAt: Date.now(), draftText: draft });
        refreshRecovery();
        setDraft("");
      }
      activeSessionRef.current = null;
      setPanel("");
      setUnreadIds(new Set());
    }
    previousRoleRef.current = role || null;
  }, [role, roomId, link, sessionName, draft, refreshRecovery]);

  useEffect(() => {
    setRecipient("everyone");
    setPanel("");
    setUnreadIds(new Set());
    previousMessageIdsRef.current = new Set((chatMessages || []).map((message) => message.id));
    atBottomRef.current = true;
  }, [roomId, role]);
  useEffect(() => {
    const isGone = !["everyone", "host"].includes(recipient) && !participants.some((person) => person.participantId === recipient && person.status === "connected");
    if (isGone) setRecipient("everyone");
  }, [recipient, participants]);
  const hostRecovering = hostRecovery?.state === "recovering" || (role === "host" && status === "reconnecting");
  const canSendChat = status === "connected" && !hostRecovering;
  const sendChat = () => {
    const text = draft.trim();
    if (!text || text.length > 4000 || !canSendChat) return;
    const isPerson = !["everyone", "host"].includes(recipient);
    if (!sendChatMessage(text, recipient === "everyone" ? "everyone" : "host", isPerson ? recipient : null)) return;
    atBottomRef.current = true;
    setDraft("");
    onTyping(false);
  };
  const joineeReconnecting = Boolean(role && role !== "host" && status === "reconnecting");
  const recoveryDeadline = Number(hostRecovery?.deadline) || hostDeadlineRef.current;
  const recoverySeconds = recoveryDeadline ? Math.max(0, Math.ceil((recoveryDeadline - clockNow) / 1000)) : 60;
  const handleMessageScroll = () => {
    const node = messagesRef.current;
    if (!node) return;
    atBottomRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 32;
    if (atBottomRef.current) setUnreadIds(new Set());
  };
  const togglePanel = (name) => {
    if (name === "chat" && !chatOpen) { atBottomRef.current = true; setUnreadIds(new Set()); }
    setPanel((current) => (current === name ? "" : name));
  };
  const showNewest = () => {
    atBottomRef.current = true;
    setUnreadIds(new Set());
    const node = messagesRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  };
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(link); showToast("Link copied"); }
    catch { showToast("The browser did not allow copying. Copy the link from the invite button.", "error"); }
  };

  const openSessionRecovery = () => { refreshRecovery(); setRecoveryView("sessions"); setRecoverySessionId(null); setRecoveryDraftId(null); setPanel(""); };
  const selectedRecoverySession = recoverySessions.find((item) => item.id === recoverySessionId) || null;
  const selectedRecoveryDraft = selectedRecoverySession?.drafts.find((item) => item.id === recoveryDraftId) || null;
  useEffect(() => {
    if (!selectedRecoveryDraft) { setEditorText(""); setUndoStack([]); setRedoStack([]); return; }
    setEditorText(selectedRecoveryDraft.text || "");
    const history = getRecoveredDraftHistory(selectedRecoverySession.id, selectedRecoveryDraft.id);
    setUndoStack(history.undoStack); setRedoStack(history.redoStack);
  }, [recoverySessionId, recoveryDraftId]);
  const editRecoveredDraft = (nextText) => {
    if (!selectedRecoverySession || !selectedRecoveryDraft) return;
    const nextUndo = [...undoStack.slice(-99), editorText];
    setUndoStack(nextUndo); setRedoStack([]); setEditorText(nextText);
    updateRecoveredDraft(selectedRecoverySession.id, selectedRecoveryDraft.id, nextText);
    updateRecoveredDraftHistory(selectedRecoverySession.id, selectedRecoveryDraft.id, nextUndo, []); refreshRecovery();
    setDraftNotice("Draft updated");
  };
  const undoDraftEdit = () => {
    if (!undoStack.length) return;
    const previous = undoStack[undoStack.length - 1]; const nextUndo = undoStack.slice(0, -1); const nextRedo = [...redoStack, editorText];
    setUndoStack(nextUndo); setRedoStack(nextRedo); setEditorText(previous);
    if (selectedRecoverySession && selectedRecoveryDraft) { updateRecoveredDraft(selectedRecoverySession.id, selectedRecoveryDraft.id, previous); updateRecoveredDraftHistory(selectedRecoverySession.id, selectedRecoveryDraft.id, nextUndo, nextRedo); }
    refreshRecovery(); setDraftNotice("Edit undone");
  };
  const redoDraftEdit = () => {
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1]; const nextRedo = redoStack.slice(0, -1); const nextUndo = [...undoStack, editorText];
    setRedoStack(nextRedo); setUndoStack(nextUndo); setEditorText(next);
    if (selectedRecoverySession && selectedRecoveryDraft) { updateRecoveredDraft(selectedRecoverySession.id, selectedRecoveryDraft.id, next); updateRecoveredDraftHistory(selectedRecoverySession.id, selectedRecoveryDraft.id, nextUndo, nextRedo); }
    refreshRecovery(); setDraftNotice("Edit redone");
  };
  const copyRecoveredDraft = async () => {
    try { await navigator.clipboard.writeText(editorText); setDraftNotice("Draft copied"); }
    catch { setDraftNotice("Clipboard access unavailable. Select and copy the text manually."); }
  };
  const confirmClearDraft = () => {
    if (!selectedRecoverySession || !selectedRecoveryDraft) return;
    clearRecoveredDraft(selectedRecoverySession.id, selectedRecoveryDraft.id); refreshRecovery(); setClearConfirmation(false); setDraftNotice("Draft cleared");
    setRecoveryDraftId(null); setEditorText(""); setUndoStack([]); setRedoStack([]);
    const nextSession = getRecoveredSessions().find((item) => item.id === selectedRecoverySession.id);
    if (!nextSession) { setRecoveryView("sessions"); setRecoverySessionId(null); }
  };

  useEffect(() => {
    const ask = () => setLifecycleConfirmation(true); // "End the session" under Share
    window.addEventListener("sketchizi:end-session", ask);
    return () => window.removeEventListener("sketchizi:end-session", ask);
  }, []);

  const isLive = Boolean(role) && status !== "disconnected";
  const endedDrafts = recoverySessions.reduce((sum, item) => sum + item.drafts.length, 0);
  const controls = isLive ? (
    <SessionControls
      ref={groupRef}
      status={status}
      participants={participants}
      role={role}
      permission={permission}
      requestState={requestState}
      requestCount={role === "host" ? requests.length : 0}
      unreadCount={unreadIds.size}
      panel={panel}
      onToggle={togglePanel}
      onAskToEdit={onRequestEditAccess}
      link={link}
      sessionName={sessionName}
      showToast={showToast}
    />
  ) : recoverySessions.length > 0 ? (
    <div className="session-group is-ended">
      <button type="button" onClick={openSessionRecovery} title="Messages you had not sent when the session ended">Unsent messages<b className="session-badge">{endedDrafts}</b></button>
    </div>
  ) : null;

  useEffect(() => {
    if (!recoveryView && !clearConfirmation) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      if (clearConfirmation) { event.preventDefault(); event.stopPropagation(); setClearConfirmation(false); return; }
      if (recoveryView === "draft") { event.preventDefault(); event.stopPropagation(); return; }
      event.preventDefault(); event.stopPropagation();
      if (recoveryView === "session") setRecoveryView("sessions");
      else setRecoveryView(null);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [recoveryView, clearConfirmation]);

  const recoveryPanel = recoveryView && (
    <div className={`collaboration-recovery-backdrop ${recoveryView === "draft" ? "is-editor" : ""}`} role="presentation">
      <section className="collaboration-recovery-panel" role="dialog" aria-modal="true" aria-label={recoveryView === "sessions" ? "Ended sessions" : recoveryView === "session" ? "Recovered drafts" : "Recovered draft editor"}>
        {recoveryView === "sessions" && <>
          <header className="collaboration-recovery-header"><div><h2>Ended sessions</h2><p>View and recover unsent message drafts.</p></div><button type="button" aria-label="Close ended sessions" onClick={() => setRecoveryView(null)}>×</button></header>
          <div className="collaboration-recovery-list">{recoverySessions.length === 0 ? <p className="collaboration-recovery-empty">No recovered drafts remain.</p> : recoverySessions.map((session) => <button type="button" className="collaboration-recovery-session-row" key={session.id} onClick={() => { setRecoverySessionId(session.id); setRecoveryView("session"); }}><span className="collaboration-recovery-file-icon">▤</span><span className="collaboration-recovery-session-copy"><strong>{session.name}</strong><small>Ended {formatEndedAt(session.endedAt)}</small></span><span className="collaboration-recovery-count">{session.drafts.length} {session.drafts.length === 1 ? "draft" : "drafts"}</span><span aria-hidden="true">›</span></button>)}</div>
        </>}
        {recoveryView === "session" && selectedRecoverySession && <>
          <header className="collaboration-recovery-header"><div><button type="button" className="collaboration-recovery-back" onClick={() => setRecoveryView("sessions")}>← Back to Ended sessions</button><h2>{selectedRecoverySession.name}</h2><p>Ended {formatEndedAt(selectedRecoverySession.endedAt)}</p></div><button type="button" aria-label="Close recovery" onClick={() => setRecoveryView(null)}>×</button></header>
          <div className="collaboration-recovery-list"><h3>Recovered drafts ({selectedRecoverySession.drafts.length})</h3>{selectedRecoverySession.drafts.map((item) => <button type="button" className="collaboration-recovery-draft-row" key={item.id} onClick={() => { setRecoveryDraftId(item.id); setRecoveryView("draft"); }}><span className="collaboration-recovery-number">{item.number}.</span><span className="collaboration-recovery-session-copy"><strong>Recovered draft {item.number} <em>Not sent</em></strong><small>{item.text.trim().replace(/\s+/g, " ").slice(0, 80) || "(Empty draft)"}</small></span><span aria-hidden="true">›</span></button>)}</div>
        </>}
        {recoveryView === "draft" && selectedRecoverySession && selectedRecoveryDraft && <>
          <header className="collaboration-recovery-header editor-heading"><div><button type="button" className="collaboration-recovery-back" onClick={() => setRecoveryView("session")}>← Back to recovered drafts</button><h2>{selectedRecoverySession.name}</h2><p>Ended {formatEndedAt(selectedRecoverySession.endedAt)}</p></div><span className="collaboration-not-sent">Not sent</span></header>
          <div className="collaboration-recovery-editor-layout">
            <aside className="collaboration-recovery-draft-nav"><h3>Recovered drafts ({selectedRecoverySession.drafts.length})</h3>{selectedRecoverySession.drafts.map((item) => <button type="button" key={item.id} className={item.id === recoveryDraftId ? "active" : ""} onClick={() => setRecoveryDraftId(item.id)}><strong>{item.number}. <em>Not sent</em></strong><small>{item.text.trim().replace(/\s+/g, " ").slice(0, 48) || "(Empty draft)"}</small></button>)}</aside>
            <div className="collaboration-recovery-editor-main"><div className="collaboration-recovery-editor-toolbar"><button type="button" disabled={!undoStack.length} title="Undo (Ctrl/Cmd+Z)" onClick={undoDraftEdit}>↶ <span>Undo</span></button><button type="button" disabled={!redoStack.length} title="Redo (Ctrl+Y / Cmd+Shift+Z)" onClick={redoDraftEdit}>↷ <span>Redo</span></button><span className="collaboration-toolbar-spacer" /><button type="button" onClick={copyRecoveredDraft}>▢ <span>Copy</span></button><button type="button" className="is-danger" onClick={() => setClearConfirmation(true)}>♜ <span>Clear draft</span></button></div>
              <textarea className="collaboration-recovered-textarea" aria-label="Recovered draft text" value={editorText} onChange={(event) => editRecoveredDraft(event.target.value)} onKeyDown={(event) => { const mac = /Mac|iPhone|iPad/.test(navigator.platform || ""); const mod = mac ? event.metaKey : event.ctrlKey; if (mod && event.key.toLowerCase() === "z") { event.preventDefault(); if (event.shiftKey) redoDraftEdit(); else undoDraftEdit(); } else if (!mac && event.ctrlKey && event.key.toLowerCase() === "y") { event.preventDefault(); redoDraftEdit(); } }} placeholder="This draft is empty. Start typing to add your message." />
              <div className="collaboration-recovery-editor-footer"><span>{editorText.length} characters</span><span>Saved in this tab</span></div>
              {draftNotice && <div className="collaboration-draft-notice" role="status"><span>{draftNotice}</span>{(draftNotice === "Draft updated" || draftNotice === "Edit redone") && undoStack.length > 0 && <button type="button" onClick={undoDraftEdit}>Undo</button>}{draftNotice === "Edit undone" && redoStack.length > 0 && <button type="button" onClick={redoDraftEdit}>Redo</button>}<button type="button" aria-label="Dismiss notice" onClick={() => setDraftNotice("")}>×</button></div>}
            </div>
          </div>
          {clearConfirmation && <div className="collaboration-confirm-backdrop"><section className="collaboration-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="clear-draft-title"><h3 id="clear-draft-title">Clear unsent draft?</h3><p>This will permanently discard your recovered message from this browser tab. You cannot undo this action.</p><div><button type="button" className="secondary" onClick={() => setClearConfirmation(false)}>Cancel</button><button type="button" className="is-danger" onClick={confirmClearDraft}>Clear draft</button></div></section></div>}
        </>}
      </section>
    </div>
  );

  return (
    <>
      {open && <div className="collaboration-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}><section className="collaboration-dialog" role="dialog" aria-modal="true" aria-labelledby="collaboration-title"><div className="collaboration-dialog-header"><div><strong id="collaboration-title">{mode === "create" ? "Create collaboration" : "Join collaboration"}</strong></div><button type="button" onClick={() => setOpen(false)} aria-label="Close collaboration">×</button></div>
        {mode === "create" && collaborationCreationState === "blocked" && <div className="collaboration-copy" role="status">Hosting is currently unavailable. Close this dialog and try Start Collaboration again when sign-in is available.</div>}
        {mode === "create" && collaborationCreationState === "creating" && <p className="collaboration-copy" role="status">Verifying your account and creating collaboration…</p>}
        {mode === "create" && collaborationCreationState === "idle" && <form onSubmit={(event) => { event.preventDefault(); createCollaboration(); }}><label className="collaboration-field"><span>Collaboration name</span><input autoFocus value={draftName} maxLength={120} placeholder="e.g. Backend Architecture Discussion" onChange={(event) => setDraftName(event.target.value)} /></label><div className="collaboration-actions"><button type="submit" disabled={!draftName.trim()}>Create collaboration</button><button type="button" className="secondary" onClick={() => setOpen(false)}>Cancel</button></div></form>}
        {mode === "join" && <form onSubmit={(event) => { event.preventDefault(); if (displayName.trim() && collaborationJoinState !== "joining") connectCollaboration(roomId, "", displayName); }}><p className="collaboration-copy">You were invited to join this collaboration.</p><label className="collaboration-field"><span>Your name</span><input autoFocus disabled={collaborationJoinState === "joining"} value={displayName} maxLength={48} placeholder="e.g. Alex" onChange={(event) => setDisplayName(event.target.value)} /></label><div className="collaboration-field"><span>Share link</span><input readOnly value={link || ""} /></div>{collaborationJoinState === "joining" && <div className="collaboration-join-progress" role="status" aria-live="polite"><span className="collaboration-header-spinner" aria-hidden="true" /><span>Connecting to collaboration… This may take a few seconds.</span></div>}{collaborationJoinState === "failed" && <p className="collaboration-copy" role="alert">Couldn't join the collaboration. Check the error above and try again.</p>}<div className="collaboration-actions">{collaborationJoinState !== "joining" && <button type="submit" disabled={!displayName.trim()}>{collaborationJoinState === "failed" ? "Try again" : "Join collaboration"}</button>}<button type="button" className="secondary" disabled={collaborationJoinState === "joining"} onClick={() => setOpen(false)}>Cancel</button></div></form>}
        {error && <div className="collaboration-error" role="alert">{error}</div>}
      </section></div>}
      {slot && controls && createPortal(controls, slot)}
      {isLive && panel === "people" && (
        <SessionPeople
          anchorRef={groupRef}
          onClose={() => setPanel("")}
          sessionName={sessionName}
          participants={participants}
          selfId={selfId}
          role={role}
          permission={permission}
          requestState={requestState}
          requests={role === "host" ? requests : []}
          followedId={follow.followed?.participantId}
          canFollow={canFollow}
          onDecide={onDecideEditRequest}
          onAskToEdit={onRequestEditAccess}
          onStopEditing={onRevokeEditAccess}
          onRemove={(id) => { const name = participants.find((person) => person.participantId === id)?.displayName || "They"; if (onRemoveParticipant(id)) showToast(`${name} was removed from the session.`); }}
          onGoTo={(id) => { setPanel(""); follow.goTo(id); }}
          onFollow={(id) => { setPanel(""); follow.follow(id); }}
          onStopFollowing={follow.stopFollowing}
          onCopyLink={copyLink}
          onLeave={() => { setPanel(""); setLifecycleConfirmation(true); }}
          endedCount={endedDrafts}
          onOpenEnded={openSessionRecovery}
        />
      )}
      {isLive && chatOpen && (
        <SessionChat
          anchorRef={groupRef}
          onClose={() => setPanel("")}
          messages={chatMessages}
          participants={participants}
          selfId={selfId}
          role={role}
          canSend={canSendChat}
          error={chatError}
          draft={draft}
          setDraft={setDraft}
          recipient={recipient}
          setRecipient={setRecipient}
          onSend={sendChat}
          onTyping={onTyping}
          messagesRef={messagesRef}
          onScroll={handleMessageScroll}
          unreadCount={unreadIds.size}
          onShowNewest={showNewest}
        />
      )}
      {follow.followed && <FollowBanner person={follow.followed} onStop={follow.stopFollowing} />}
      {hostRecovering && <div className="collaboration-recovery-banner is-host-recovering" role="status"><span className="collaboration-banner-symbol">!</span><div><strong>{role === "host" ? "Reconnecting to collaboration" : "The host is disconnected"}</strong><span>{role === "host" ? "Trying to restore your connection…" : "We're trying to reconnect automatically. Editing and chat sending are paused."}</span></div><div className="collaboration-recovery-countdown"><span>{recoverySeconds}s</span><span className="collaboration-recovery-progress"><i style={{ width: `${Math.max(0, Math.min(100, recoverySeconds / 60 * 100))}%` }} /></span></div></div>}
      {joineeReconnecting && <div className="collaboration-recovery-banner is-joinee-reconnecting" role="status"><span className="collaboration-banner-symbol">↻</span><div><strong>Reconnecting to the session…</strong><span>We'll rejoin automatically once the connection is restored. Editing and chat sending are paused.</span></div></div>}
      {lifecycleConfirmation && <div className="collaboration-confirm-backdrop collaboration-lifecycle-confirm-backdrop"><section className="collaboration-confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="collaboration-lifecycle-title"><h3 id="collaboration-lifecycle-title">{role === "host" ? "End the session for everyone?" : "Leave the session?"}</h3><p>{role === "host" ? "Everyone keeps the drawing. The chat is not kept." : "You keep the drawing as it is now. The others go on without you."}</p><div><button type="button" className="secondary" onClick={() => setLifecycleConfirmation(false)}>{role === "host" ? "Cancel" : "Stay"}</button><button type="button" className={role === "host" ? "is-danger" : "primary"} onClick={() => { setLifecycleConfirmation(false); onLeaveOrEnd?.(true); }}>{role === "host" ? "End session" : "Leave"}</button></div></section></div>}
      {recoveryPanel}
    </>
  );
}
