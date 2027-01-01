import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chatParts } from "../src/features/collaboration/chatText.js";
import { cameraForPoint, cameraForView, isComfortable, stepCamera, viewOf } from "../src/features/collaboration/follow.js";
import { createCursorStore } from "../src/features/collaboration/cursorStore.js";
import { SketchiziCollaboration } from "../src/collaboration.js";

const read = (path) => readFile(new URL(`../src/${path}`, import.meta.url), "utf8");
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("the session is part of the top bar, and the tabs leave room for it", async () => {
  const [ui, header, css, hud] = await Promise.all(["components/app/CollaborationUI.jsx", "components/app/DesktopAppHeader.jsx", "styles/session.css", "styles/compact-hud.css"].map(read));
  assert.match(header, /desktop-app-top-controls">[\s\S]{0,160}className="session-slot" ref=\{sessionSlotRef\}/);
  assert.match(ui, /createPortal\(controls, slot\)/);
  assert.match(css, /:has\(\.session-group\) \{ --session-w: \d+px; \}/);
  assert.match(hud, /- var\(--ch-right-cluster\) - var\(--session-w, 0px\)/);
});

test("links and code in a chat message are found, and the rest stays text", () => {
  assert.deepEqual(chatParts("see https://a.dev/x_(y), then run `npm i`."), [
    { type: "text", text: "see " }, { type: "link", text: "a.dev/x_(y)", href: "https://a.dev/x_(y)" },
    { type: "text", text: ", then run " }, { type: "code", text: "npm i" }, { type: "text", text: "." },
  ]);
  assert.deepEqual(chatParts("(www.a.dev)"), [{ type: "text", text: "(" }, { type: "link", text: "www.a.dev", href: "https://www.a.dev" }, { type: "text", text: ")" }]);
  assert.deepEqual(chatParts("```\nlet a;\nlet b;\n```"), [{ type: "block", text: "let a;\nlet b;" }]);
  for (const plain of ["javascript:alert(1)", "<img src=x onerror=alert(1)>", "a ` b", "```", ""]) {
    assert.equal(chatParts(plain).map((part) => part.text).join(""), plain);
    assert.ok(chatParts(plain).every((part) => part.type === "text"));
  }
});

const screen = (scrollX, scrollY, zoom, width = 1000, height = 500) => ({ scrollX, scrollY, zoom: { value: zoom }, width, height });

test("following shows all of what the other person sees, on a screen of any size", () => {
  const theirs = viewOf(screen(-100, -50, 2));
  assert.deepEqual(theirs, { x: 100, y: 50, width: 500, height: 250 });
  const mine = screen(0, 0, 1, 400, 800);
  const camera = cameraForView(theirs, mine);
  const seen = viewOf({ ...mine, scrollX: camera.scrollX, scrollY: camera.scrollY, zoom: { value: camera.zoom } });
  assert.ok(seen.x <= 100.1 && seen.y <= 50.1 && seen.x + seen.width >= 599.9 && seen.y + seen.height >= 299.9);
  assert.equal(cameraForView({ x: 0, y: 0, width: 1e9, height: 1e9 }, mine).zoom, 0.1);
});

test("the way there ends exactly at the place", () => {
  let state = screen(0, 0, 1);
  const target = cameraForPoint({ x: 5000, y: -3000 }, state);
  let steps = 0;
  for (let next; next !== target; steps += 1) { next = stepCamera(state, target); state = { ...state, scrollX: next.scrollX, scrollY: next.scrollY, zoom: { value: next.zoom } }; assert.ok(steps < 100); }
  assert.deepEqual([state.scrollX, state.scrollY], [target.scrollX, target.scrollY]);
  assert.equal(isComfortable({ x: 5000, y: -3000 }, state), true);
  assert.equal(isComfortable({ x: 5490, y: -3000 }, state), false);
});

test("the store keeps what is on someone's screen until they are gone", () => {
  const store = createCursorStore();
  const view = { x: 0, y: 0, width: 10, height: 10 };
  store.set("a", { x: 1, y: 2 }, view);
  store.set("a", { x: 3, y: 4 });
  assert.deepEqual([store.get("a"), store.getView("a")], [{ x: 3, y: 4 }, view]);
  store.replace([]);
  assert.deepEqual([store.get("a"), store.getView("a")], [null, null]);
});

const person = (participantId, color, joinedAt, more = {}) => ({ participantId, displayName: participantId, color, joinedAt, status: "connected", permission: "viewer", ...more });
function room(callbacks = {}) {
  const client = new SketchiziCollaboration({ roomId: "session-bar-test-room-0001", displayName: "Me", ...callbacks });
  client.sent = [];
  client.send = (message) => { client.sent.push(message); return true; };
  client.joined = true;
  client.isSharing = () => true;
  return client;
}

test("whoever came later takes a free colour, and the one before keeps theirs", () => {
  const later = room();
  const { color } = later.localPresence;
  later.presence = [person("host", color, 1), person(later.clientId, color, 2)];
  later.keepOwnColor();
  assert.notEqual(later.localPresence.color, color);
  assert.equal(later.presence[1].color, later.localPresence.color);
  assert.equal(later.sent.at(-1).presence.color, later.localPresence.color);

  const first = room();
  const own = first.localPresence.color;
  first.presence = [person(first.clientId, own, 1), person("guest", own, 2)];
  first.keepOwnColor();
  assert.equal(first.localPresence.color, own);
  assert.equal(first.sent.length, 0);
});

test("the view goes out at most once per interval, the last one, and only when it changed", async () => {
  const client = room();
  for (let x = 0; x < 20; x += 1) client.updateView({ x, y: 0, width: 10, height: 10 });
  await wait(130);
  client.updateView({ x: 19, y: 0, width: 10, height: 10 });
  await wait(130);
  assert.deepEqual(client.sent.map((message) => message.presence), [{ viewport: { x: 19, y: 0, width: 10, height: 10 } }]);
});

test("typing is told once when it starts and once when it stops", () => {
  const client = room();
  client.setTyping(true); client.setTyping(true); client.setTyping(false); client.setTyping(false);
  assert.deepEqual(client.sent.map((message) => message.presence.typing), [true, false]);
  clearTimeout(client.typingTimer);
});

test("Enter creates or joins a session, and nothing is locked or left over when it ends", async () => {
  const ui = await read("components/app/CollaborationUI.jsx");
  const start = await read("components/session/SessionStart.jsx");
  assert.match(ui, /onCreate=\{createCollaboration\} onJoin=\{\(\) => connectCollaboration\(roomId, "", displayName\)\}/);
  assert.match(start, /<form className="ss-body" onSubmit=\{submit\}>/);
  assert.match(start, /if \(busy \|\| !value\.trim\(\)\) return;\s*if \(create\) onCreate\(\); else onJoin\(\);/);
  assert.doesNotMatch(ui, /Return to canvas|<span>Session ended/);
  assert.match(await read("App.jsx"), /const collaborationCanEdit = !isRoomTabActive \|\| !collaborationRoom \|\|/);
});

test("only the host can remove someone, and never themselves", () => {
  const client = room();
  client.role = "joinee";
  assert.equal(client.removeParticipant("someone"), false);
  client.role = "host";
  assert.equal(client.removeParticipant(client.clientId), false);
  assert.equal(client.removeParticipant("someone"), true);
  assert.deepEqual(client.sent.map(({ type, participantId }) => [type, participantId]), [["participant:remove", "someone"]]);
});

test("the host hears who left or lost the connection, but not about someone they removed themselves", () => {
  const gone = [];
  const client = room({ onDeparture: ({ person: who, left }) => gone.push([who.participantId, left]) });
  client.role = "host";
  client.presence = ["a", "b", "c"].map((id) => person(id, "#7c3aed", 1));
  const receive = (message) => client.handleMessage({ roomId: client.roomId, ...message });
  receive({ type: "presence:update", clientId: "a", presence: { status: "disconnected" } });
  receive({ type: "presence:update", clientId: "a", presence: { status: "disconnected" } });
  receive({ type: "presence:remove", clientId: "b" });
  client.removeParticipant("c");
  receive({ type: "presence:remove", clientId: "c" });
  assert.deepEqual(gone, [["a", false], ["b", true]]);
});
