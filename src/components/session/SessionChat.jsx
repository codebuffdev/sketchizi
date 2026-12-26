import { useEffect, useMemo, useRef } from "react";
import PersonAvatar from "./PersonAvatar.jsx";
import SessionPanel from "./SessionPanel.jsx";
import { chatParts } from "../../features/collaboration/chatText.js";

const TOGETHER_MS = 5 * 60 * 1000;
const MAX_LENGTH = 4000;
const time = (timestamp) => new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

function MessageText({ text }) {
  return chatParts(text).map((part, index) => (
    part.type === "link" ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">{part.text}</a>
      : part.type === "code" ? <code key={index}>{part.text}</code>
        : part.type === "block" ? <pre key={index}>{part.text}</pre>
          : part.text
  ));
}

/** What one person wrote in one go, to the same people, is one entry with their name on it once. */
export function groupMessages(messages) {
  const groups = [];
  for (const message of messages) {
    const last = groups.at(-1);
    const previous = last?.messages.at(-1);
    const together = previous && previous.senderId === message.senderId && previous.audience === message.audience
      && previous.conversationId === message.conversationId && Math.abs(message.timestamp - previous.timestamp) < TOGETHER_MS;
    if (together) last.messages.push(message);
    else groups.push({ id: message.id, messages: [message] });
  }
  return groups;
}

export default function SessionChat({
  anchorRef, onClose, messages, participants, selfId, role, canSend, error,
  draft, setDraft, recipient, setRecipient, onSend, onTyping, messagesRef, onScroll, unreadCount, onShowNewest,
}) {
  const inputRef = useRef(null);
  const groups = useMemo(() => groupMessages(messages), [messages]);
  const others = participants.filter((person) => person.participantId !== selfId && person.status === "connected");
  const typing = others.filter((person) => person.typing).map((person) => person.displayName);
  const byId = new Map(participants.map((person) => [person.participantId, person]));

  useEffect(() => { inputRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  }, [draft]);

  const privateLabel = (message) => {
    if (message.audience !== "host") return "";
    if (role !== "host") return message.senderId === selfId ? "only to the host" : "only to you";
    return message.senderId === selfId ? `only to ${byId.get(message.conversationId)?.displayName || "one person"}` : "only to you";
  };

  return (
    <SessionPanel anchorRef={anchorRef} className="session-chat" label="Session chat" onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }}>
      <header className="session-panel-head">
        <strong>Chat</strong>
        <button type="button" className="session-close" onClick={onClose} aria-label="Close chat">×</button>
      </header>
      <div className="session-messages" ref={messagesRef} onScroll={onScroll} role="log" aria-live="polite">
        {!groups.length && <p className="session-messages-empty">No messages yet</p>}
        {groups.map((group) => {
          const [first] = group.messages;
          const isOwn = first.senderId === selfId;
          const only = privateLabel(first);
          return (
            <article className="session-message" key={group.id}>
              <PersonAvatar name={first.senderName} color={byId.get(first.senderId)?.color} away={!byId.has(first.senderId)} />
              <div>
                <span className="session-message-by"><b>{isOwn ? "You" : first.senderName}</b> <time dateTime={new Date(first.timestamp).toISOString()}>{time(first.timestamp)}</time>{only && <em> · {only}</em>}</span>
                {group.messages.map((message) => <p key={message.id} data-chat-message-id={message.id}><MessageText text={message.text} /></p>)}
              </div>
            </article>
          );
        })}
      </div>
      <div className="session-chat-state" aria-live="polite">
        {unreadCount > 0 ? <button type="button" onClick={onShowNewest}>↓ {unreadCount} new</button>
          : typing.length > 0 && <span>{typing.length > 2 ? "Several people are" : `${typing.join(" and ")} ${typing.length === 1 ? "is" : "are"}`} typing…</span>}
      </div>
      {error && <p className="session-chat-error" role="alert">{error}</p>}
      <form className="session-composer" onSubmit={(event) => { event.preventDefault(); onSend(); }}>
        <select value={recipient} onChange={(event) => setRecipient(event.target.value)} aria-label="Send to">
          <option value="everyone">Everyone</option>
          {role === "host" ? others.map((person) => <option key={person.participantId} value={person.participantId}>Only {person.displayName}</option>) : <option value="host">Only the host</option>}
        </select>
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          maxLength={MAX_LENGTH}
          placeholder={canSend ? "Message" : "Waiting for the connection…"}
          aria-label="Chat message"
          onChange={(event) => { setDraft(event.target.value); onTyping(Boolean(event.target.value.trim()) && recipient === "everyone"); }}
          onBlur={() => onTyping(false)}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); onSend(); } }}
        />
        <button type="submit" className="session-send" disabled={!canSend || !draft.trim()} aria-label="Send" title="Send (Enter)">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12h13M12 6l6 6-6 6" /></svg>
        </button>
      </form>
      {draft.length > MAX_LENGTH * 0.9 && <small className="session-composer-count">{draft.length} of {MAX_LENGTH}</small>}
    </SessionPanel>
  );
}
