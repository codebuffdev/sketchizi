import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFlushOnLeave } from "../../hooks/useFlushOnLeave.js";
import AddressPlanner from "./AddressPlanner.jsx";
import { applyFix } from "./networkFixes.js";
import { newSession, runConfig } from "./networkCli.js";
import { configText, routerJobs, shortAddress } from "./networkConfigText.js";
import { autoSetup } from "./networkAutoSetup.js";
import { adviceFor, shortProblem } from "./networkAdvice.js";
import { NetworkAdvice, SelectionBar } from "./NetworkBar.jsx";
import PhoneNetwork from "./PhoneNetwork.jsx";
import NetworkStart from "./NetworkStart.jsx";
import { targetFor } from "./networkNames.js";
import { labTour } from "./networkTour.js";
import NetworkTour from "./NetworkTour.jsx";
import { H, W, cableLabels, cableLines, centre } from "./networkGeometry.js";
import { allConfigs, pictureSvg, savePicture, saveText } from "./networkPicture.js";
import { EXPORT_EVENT } from "../navigation/exportStudioShortcut.js";
import NetworkPackets from "./NetworkPackets.jsx";
import { MOST_RECORDS, leaseRecord, recordsOf, totalsOf } from "./networkPackets.js";
import { TOUR_EVENT } from "../diagram-tour/tourEvent.js";
import { KINDS, MAX_DEVICES, addDevice, checkConnection, connect, deviceById, isCiscoLike, kindOf, readLab, removeLinks, renameDevice } from "./networkModel.js";
import { AREA_LEAST, MAX_MARKS, addMark, allItems, areaAround, boundsOf, boxOf, cleanText, hasItem, isEmptyLab, markById, marksOf, newMark, pasteItems, patchItems, removeItems, withInside } from "./networkMarks.js";
import NetworkMark, { NameEditor } from "./NetworkMark.jsx";
import { findProblems, mainAddress, ping, requestLease, visit } from "./networkSim.js";
import { setLabDescriber } from "./newLab.js";
import { labInWords } from "./networkWords.js";
import { Choice } from "./NetworkFields.jsx";
import NetIcon from "./NetworkIcons.jsx";
import NetworkSettings, { CableSettings, ProblemList } from "./NetworkSettings.jsx";
import NetworkTerminal from "./NetworkTerminal.jsx";
import { usePageLink } from "../collaboration/usePageLink.js";
import BoardDock, { partsRoom, useRaisedDock } from "../../components/app/BoardDock.jsx";
import { barRoom } from "../canvas/barRoom.js";
import useZoomKeys from "../canvas/useZoomKeys.js";
import { FrameViewBar } from "../../components/app/ViewBar.jsx";
import ViewPanel from "../../components/app/ViewPanel.jsx";
import { SwitchRow } from "../../components/app/barParts.jsx";
import { useOneBar } from "../hud/useOneBar.js";
import { EXAMPLES } from "./networkExamples.js";
import "./network-lab.css";

setLabDescriber(labInWords);

const MIN_ZOOM = 0.25, MAX_ZOOM = 2, STEP_MS = 420, SAVE_MS = 400, HISTORY = 100;
const PANEL = 372, GRID = 80;
/** Where each tab was last looked at; not part of the document, so looking around never saves. */
const lastViews = new Map();
/** Empty tabs where "Blank" was chosen. */
const blankTabs = new Set();
/** What was sent in each tab since the page was opened; not part of the document either. */
const lastPackets = new Map();
let recordNumber = 0;
/** Machines that were copied, with the network they came from; also for the other Network tabs. */
let copied = null; // { lab, ids, text }
/** Whether the cables show addresses, for all Network tabs of this browser. */
const ADDRESSES_KEY = "sketchizi-network-addresses";
const readAddresses = () => { try { return localStorage.getItem(ADDRESSES_KEY) !== "off"; } catch { return true; } };
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const isTyping = (target) => target instanceof Element && Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
/** A click on the network takes the keys away from a text field, or from the tab that was clicked before: Delete would go there. */
const takeKeys = (stage) => { const at = document.activeElement; if (at instanceof HTMLElement && (isTyping(at) || !stage?.contains(at))) at.blur(); };
const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function NetworkTab({ tabId, name: tabName, lab: stored, incoming = null, live = null, active = true, isDarkTheme, onChange, showToast, onToggleZen = null, isZen = false }) {
  const oneBar = useOneBar();
  const [dockRef, raised] = useRaisedDock(oneBar);
  const [lab, setLabState] = useState(() => readLab(stored));
  const [view, setViewState] = useState(() => lastViews.get(tabId) || { x: 0, y: 0, zoom: 1 });
  const [selected, setSelected] = useState([]); // machines, areas and notes, by id
  const [cableId, setCableId] = useState(null);
  const [drawing, setDrawing] = useState(false); // the next drag draws an area
  const [draft, setDraft] = useState(null); // an area or note that has no text yet, so not part of the network yet
  const [editing, setEditing] = useState(null); // whose name or text is being typed
  const [panel, setPanel] = useState(null); // "machine" | "cable" | "planner" | "problems" | "save" | "setup" | "packets"
  const [part, setPart] = useState("settings");
  const [sessions, setSessions] = useState({});
  const [cable, setCable] = useState(null); // null, or the kind of cable in hand: "auto" | "copper" | "fibre"
  const [pulled, setPulled] = useState(null); // { from, x, y, over, check, back }
  const [moved, setMoved] = useState(null); // { id: { x, y } } while machines are dragged
  const [ghost, setGhost] = useState(null);
  const [box, setBox] = useState(null); // { x, y, width, height } while machines are chosen with a box
  const [pinging, setPinging] = useState(null); // { from, to }
  const [result, setResult] = useState(null); // { ok, text, fix, at, path }
  const [tour, setTour] = useState(null); // { steps, step }
  const [focus, setFocus] = useState(""); // the part of the settings to open
  const [done, setDone] = useState([]); // what "Set it up for me" changed
  const [records, setRecordsState] = useState(() => lastPackets.get(tabId) || []);
  const [watch, setWatch] = useState(null); // { id, at }: the packet that is followed, and where it is
  const [flight, setFlight] = useState(null); // { label, tone }
  const [blank, setBlank] = useState(() => blankTabs.has(tabId));
  const [hushed, setHushed] = useState(false); // the advice was closed
  const [addresses, setAddresses] = useState(readAddresses);
  const [, tick] = useState(0);

  const stageRef = useRef(null), packetRef = useRef(null), panelRef = useRef(null);
  const labRef = useRef(lab), viewRef = useRef(view), history = useRef({ past: [], future: [] });
  const saveTimer = useRef(0), dirty = useRef(false), flightId = useRef(0), backTimer = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const liveRef = useRef(live);
  liveRef.current = live;

  /* ---- saving: this component owns the live copy, the tab gets it a moment later ---- */
  const flush = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    if (!dirty.current) return;
    dirty.current = false;
    onChangeRef.current?.(labRef.current);
  }, []);
  useEffect(() => flush, [flush]);
  useFlushOnLeave(flush);
  const setLab = useCallback((next) => {
    if (liveRef.current?.locked) return;
    liveRef.current?.push(next);
    labRef.current = next;
    setLabState(next);
    dirty.current = true;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flush, SAVE_MS);
  }, [flush]);
  const commit = useCallback((next) => {
    if (!next || next === labRef.current || liveRef.current?.locked) return;
    history.current = { past: [...history.current.past, labRef.current].slice(-HISTORY), future: [] };
    setLab(next);
    setResult(null); // what a ping said about the network before
  }, [setLab]);
  // Another computer changed this network; the first one seen is already in `lab`.
  const arrived = useRef(incoming?.nonce);
  useEffect(() => {
    if (!incoming?.networkLab || incoming.nonce === arrived.current) return;
    arrived.current = incoming.nonce;
    const next = readLab(incoming.networkLab);
    commit(next);
    setSelected((ids) => ids.filter((id) => hasItem(next, id)));
    setCableId((id) => (next.links.some((link) => link.id === id) ? id : null));
  }, [incoming, commit]);
  // What someone else in the room did. It goes into the steps of Undo as well, so that Undo takes back only one's own work.
  usePageLink(live, stageRef, (change) => {
    const changed = change(labRef.current), { past, future } = history.current;
    if (changed === labRef.current) return;
    const next = readLab(changed);
    history.current = { past: past.map(change), future: future.map(change) };
    labRef.current = next; setLabState(next);
    dirty.current = true;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flush, SAVE_MS);
    setSelected((ids) => (ids.every((id) => hasItem(next, id)) ? ids : ids.filter((id) => hasItem(next, id))));
    setCableId((id) => (next.links.some((link) => link.id === id) ? id : null));
  });
  const travel = (from, to) => {
    const next = history.current[from].at(-1);
    if (!next) return;
    history.current = { ...history.current, [from]: history.current[from].slice(0, -1), [to]: [...history.current[to], labRef.current] };
    setLab(next);
    setResult(null);
    setSelected((ids) => (ids.every((id) => hasItem(next, id)) ? ids : ids.filter((id) => hasItem(next, id))));
  };
  const undo = () => travel("past", "future"), redo = () => travel("future", "past");

  /* ---- view ---- */
  const setView = useCallback((next) => { viewRef.current = next; lastViews.set(tabId, next); setViewState(next); }, [tabId]);
  const zoomTo = useCallback((zoom, point) => {
    const { width, height } = stageRef.current.getBoundingClientRect(), current = viewRef.current, to = clamp(zoom, MIN_ZOOM, MAX_ZOOM);
    const at = point || { x: width / 2, y: height / 2 };
    setView({ zoom: to, x: at.x - ((at.x - current.x) / current.zoom) * to, y: at.y - ((at.y - current.y) / current.zoom) * to });
  }, [setView]);
  /** Moves the view there in a moment, unless something else moves it meanwhile. `room.current.at` says it was not the person. */
  const room = useRef(null); // { from, at }: the view before the panel took its place, and the one it has now
  const gliding = useRef(0);
  const glide = useCallback((to) => {
    const turn = gliding.current += 1; // one that starts takes over from one that is still moving
    const from = viewRef.current, start = performance.now(), whole = calm() ? 0 : 180;
    let mine = from;
    const step = (now) => {
      if (viewRef.current !== mine || gliding.current !== turn) return;
      const t = whole ? clamp((now - start) / whole, 0, 1) : 1, ease = 1 - (1 - t) ** 3, between = (key) => from[key] + (to[key] - from[key]) * ease;
      mine = t < 1 ? { x: between("x"), y: between("y"), zoom: between("zoom") } : to;
      if (room.current) room.current.at = mine;
      setView(mine);
      if (t < 1) window.requestAnimationFrame(step);
    };
    if (whole) window.requestAnimationFrame(step); else step(start);
  }, [setView]);
  /** Everything in the free part of the stage: below the bars and beside an open panel. */
  const fit = useCallback((withPanel = Boolean(panelRef.current), below = 0) => {
    const around = boundsOf(allItems(labRef.current)), box = stageRef.current?.getBoundingClientRect();
    if (!box?.width) return;
    // Below the two rows at the top and above the machines; from 768px up everything that is said stands above the machines.
    const phone = box.width < 700, parts = partsRoom(stageRef.current), right = !phone && withPanel ? PANEL + (parts ? 36 : 80) : phone ? 16 : parts ? 24 : 80, left = parts ? 84 : phone ? 16 : 40;
    const top = parts ? 28 + barRoom(box.top) : phone ? 24 : 162, bottom = (parts ? parts + 60 : phone ? (withPanel ? box.height * 0.5 : 180) : 92) + (parts ? Math.max(0, below - 60) : below);
    const width = Math.max(120, box.width - left - right), height = Math.max(120, box.height - top - bottom);
    if (!around) { setView({ x: left + width / 2, y: top + height / 2, zoom: 1 }); return; }
    const { x: x1, y: y1 } = around, x2 = x1 + around.width, y2 = y1 + around.height;
    const zoom = clamp(Math.min(width / (x2 - x1), height / (y2 - y1), 1.15), MIN_ZOOM, MAX_ZOOM);
    setView({ zoom, x: left + (width - (x2 - x1) * zoom) / 2 - x1 * zoom, y: top + (height - (y2 - y1) * zoom) / 2 - y1 * zoom });
  }, [setView]);
  useLayoutEffect(() => { if (!lastViews.has(tabId)) fit(false); }, [tabId, fit]);
  const toWorld = (event) => { const box = stageRef.current.getBoundingClientRect(), { x, y, zoom } = viewRef.current; return { x: (event.clientX - box.left - x) / zoom, y: (event.clientY - box.top - y) / zoom }; };
  useEffect(() => {
    const stage = stageRef.current;
    const onWheel = (event) => {
      if (!stage.querySelector(".nl-world-area")?.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      const scale = event.deltaMode === 1 ? 16 : 1, box = stage.getBoundingClientRect(), current = viewRef.current;
      if (event.ctrlKey || event.metaKey) zoomTo(current.zoom * Math.exp(-clamp(event.deltaY * scale, -60, 60) * 0.008), { x: event.clientX - box.left, y: event.clientY - box.top });
      else setView({ ...current, x: current.x - (event.shiftKey ? event.deltaY : event.deltaX) * scale, y: current.y - (event.shiftKey ? 0 : event.deltaY) * scale });
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [setView, zoomTo]);

  /* ---- what is wrong ---- */
  const problems = useMemo(() => findProblems(lab), [lab]);
  const levels = useMemo(() => {
    const worst = new Map(), rank = { setup: 1, warn: 2, bad: 3 };
    for (const problem of problems) { const key = problem.link || problem.device; if ((rank[worst.get(key)] || 0) < rank[problem.level]) worst.set(key, problem.level); }
    return worst;
  }, [problems]);
  // Worked out a moment later, so that typing and dragging never wait for it.
  const calmLab = useDeferredValue(lab);
  const setup = useMemo(() => (calmLab.links.length ? autoSetup(calmLab) : { changes: [] }), [calmLab]);
  const serious = problems.filter((problem) => problem.level !== "setup");
  const advice = useMemo(() => adviceFor(problems, setup.changes.length > 0), [problems, setup]);
  const lines = useMemo(() => cableLines(lab, moved), [lab, moved]);
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const chosen = selected.length === 1 ? deviceById(lab, selected[0]) : null;
  const chosenMark = selected.length === 1 ? markById(lab, selected[0]) : null;
  const chosenCable = lab.links.find((link) => link.id === cableId) || null;
  const shownPanel = panel === "machine" ? (chosen ? "machine" : null) : panel === "cable" ? (chosenCable ? "cable" : null) : panel;

  /** Selecting only shows a small bar; the settings open when asked for, and then stay open for the next machine or cable. */
  const pick = (ids, open = false) => { const settings = panel === "machine" || panel === "cable"; setSelected(ids); setCableId(null); if (ids.length === 1 && (open || settings)) setPanel("machine"); else if (settings) setPanel(null); };
  const pickCable = (id, open = false) => { setCableId(id); setSelected([]); if (open || panel === "machine") setPanel("cable"); };
  const showProblem = (problem) => { if (problem.link) pickCable(problem.link, true); else { setFocus(""); setPart("settings"); pick([problem.device], true); } };

  /* ---- packets ---- */
  /** Moves the dot along the cables. `legs`: `[{ steps, label, tone }]`. Resolves true, or false when something else started. */
  const fly = useCallback(async (legs) => {
    flightId.current += 1;
    const id = flightId.current;
    const all = legs.filter((leg) => leg.steps.length);
    if (!all.length || calm()) return true;
    const long = all.reduce((sum, leg) => sum + leg.steps.length, 0), each = Math.max(170, Math.min(STEP_MS, 7000 / long));
    for (const leg of all) {
      setFlight({ label: leg.label, tone: leg.tone || "go" });
      for (const step of leg.steps) {
        const done = await new Promise((resolve) => {
          const start = performance.now();
          const frame = (now) => {
            if (flightId.current !== id) { resolve(false); return; }
            const line = linesRef.current.get(step.link), link = labRef.current.links.find((item) => item.id === step.link), t = Math.min(1, (now - start) / each), ease = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
            if (line && link && packetRef.current) {
              const [a, b] = link.a.device === step.from ? [line.from, line.to] : [line.to, line.from];
              packetRef.current.setAttribute("transform", `translate(${a.x + (b.x - a.x) * ease} ${a.y + (b.y - a.y) * ease})`);
              packetRef.current.style.visibility = "visible";
            }
            if (t < 1) window.requestAnimationFrame(frame); else resolve(true);
          };
          window.requestAnimationFrame(frame);
        });
        if (!done) return false;
      }
    }
    setFlight(null);
    return true;
  }, []);
  useEffect(() => () => { flightId.current += 1; window.clearTimeout(backTimer.current); }, []);
  /** Keeps what was sent; gives the number of the last one, which is the packet itself. */
  const setRecords = (next) => { lastPackets.set(tabId, next); setRecordsState(next); };
  const keep = (list) => {
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }), made = list.filter(Boolean).map((record) => ({ ...record, id: (recordNumber += 1), time }));
    if (made.length) setRecords([...(lastPackets.get(tabId) || []), ...made].slice(-MOST_RECORDS));
    return made.at(-1)?.id;
  };
  /** Shows a kept packet at one of its stops; without an id, the list. */
  const watchPacket = (id, at = 0) => {
    flightId.current += 1; setFlight(null);
    if (!id) { setWatch(null); return; }
    const record = (lastPackets.get(tabId) || []).find((item) => item.id === id), stop = record?.stops[at];
    if (!stop) return;
    const onward = watch?.id === id && at === watch.at + 1;
    setWatch({ id, at });
    if (onward) fly([{ steps: stop.steps, label: stop.message || record.kind, tone: stop.way === "back" ? "back" : "go" }]);
  };
  const followIt = (id) => { setSelected([]); setCableId(null); setPinging(null); setResult(null); setPanel("packets"); watchPacket(id); const was = viewRef.current; fit(true); room.current = { from: room.current?.at === was ? room.current.from : was, at: viewRef.current }; };
  /** The questions to the name server that come before the packet itself. */
  const askLegs = (names) => (names?.trips || []).flatMap((trip) => [{ steps: trip.there?.steps || [], label: `Where is ${names.name}?` }, ...(trip.back ? [{ steps: trip.back.steps, label: names.ok ? names.ip : "Not known", tone: "back" }] : [])]);
  const showPing = async (answer, from, names) => {
    const start = deviceById(labRef.current, from), to = answer.target;
    setResult(null);
    const web = answer.there?.packet?.proto === "tcp", sent = keep(recordsOf(labRef.current, answer, names));
    const path = answer.there?.steps || [];
    const legs = [...askLegs(names), { steps: answer.there?.steps || [], label: web ? "Web page?" : "Ping" }, { steps: answer.back?.steps || [], label: "Answer", tone: "back" }];
    if (!await fly(legs)) return;
    const hops = new Set(path.map((step) => step.link)).size; // the cables that light up
    setResult(answer.ok ? { ok: true, text: `${start.name} ${web ? `opens the web page of ${answer.server}` : `reaches ${names?.trips.length ? `${names.name} (${to})` : to}, and the answer comes back`}.`, hops, notes: answer.there.notes, sent, path } : { ok: false, text: answer.reason, sent, fix: answer.fix, at: answer.at, path });
  };
  const showLease = async (answer, id) => {
    const sent = keep([leaseRecord(labRef.current, answer, id)]);
    setResult(null);
    if (!await fly(answer.messages.map((message, index) => ({ steps: message.steps, label: message.name, tone: index % 2 ? "back" : "go" })))) return;
    const { name } = deviceById(labRef.current, id) || {};
    setResult(answer.ok ? { ok: true, text: `${name} got ${answer.lease.ip}/${answer.lease.prefix} from ${deviceById(labRef.current, answer.lease.server)?.name}${answer.relay ? `, passed on by ${answer.relay}` : ""}.`, sent } : { ok: false, text: answer.reason, fix: answer.fix, at: id, sent });
  };
  const askLease = (from, id, port) => { const answer = requestLease(from, id, port); commit(answer.lab); showLease(answer, id); };
  const showNames = async (names, id) => { const sent = keep(recordsOf(labRef.current, null, names)); setResult(null); if (await fly(askLegs(names))) setResult(names.ok ? { ok: true, text: `${names.name} is ${names.ip}${names.server ? `, says ${names.server}` : ""}.`, sent } : { ok: false, text: names.reason, sent, fix: names.fix, at: id }); };
  const targetOf = (text) => { const named = lab.devices.find((device) => device.id === text || device.name.toLowerCase() === text.trim().toLowerCase()); return named ? mainAddress(named) : text.trim(); };
  const sendPing = (asked = pinging) => {
    const from = deviceById(lab, asked.from), named = deviceById(lab, asked.to) || lab.devices.find((device) => device.name.toLowerCase() === asked.to.trim().toLowerCase()), target = targetOf(asked.to);
    if (!from) { setResult({ ok: false, text: "Click the machine that sends the ping, then the one it goes to." }); return; }
    if (!asked.to.trim()) { setResult({ ok: false, text: "Choose where the ping goes." }); return; }
    if (named && !target) { setResult({ ok: false, at: named.id, text: kindOf(named).role === "switch" ? `${named.name} only passes frames on; it has no address to ping.` : `${named.name} has no address yet.` }); return; }
    const found = targetFor(lab, from.id, target);
    if (!found.ok) { if (found.trips.length || /^[^.\s]+(\.[^.\s]+)+$/.test(target) && !/^[\d.]+$/.test(target)) showNames(found, from.id); else setResult({ ok: false, text: `“${target}” is neither a machine here nor an IP address.` }); return; }
    showPing(asked.what === "web" ? visit(lab, from.id, found.ip) : ping(lab, from.id, found.ip), from.id, found);
  };
  const fix = (repair) => { if (repair.type === "show") { setPinging(null); setResult(null); setFocus(""); setPart("settings"); pick([repair.device], true); window.setTimeout(() => { setFocus(repair.part); window.setTimeout(() => panelRef.current?.querySelector(".nl-fold[open]")?.scrollIntoView({ block: "nearest" }), 60); }, 0); return; } if (repair.type === "lease") { askLease(labRef.current, repair.device); return; } commit(applyFix(labRef.current, repair)); setResult(null); };

  /* ---- machines ---- */
  const place = (kind, at) => {
    const { current } = labRef;
    if (current.devices.length >= MAX_DEVICES) { showToast?.(`A network can have ${MAX_DEVICES} machines.`, "error"); return; }
    const spot = at || freeSpot(current);
    const next = addDevice(current, kind, spot);
    commit(next.lab);
    pick([next.device.id]);
  };
  const freeSpot = (current, size = { width: W, height: H }) => {
    const box = stageRef.current.getBoundingClientRect(), { x, y, zoom } = viewRef.current;
    const middle = { x: (box.width / 2 - (shownPanel && box.width > 900 ? PANEL / 2 : 0) - x) / zoom - W / 2, y: (box.height / 2 - y) / zoom - H / 2 };
    for (let ring = 0; ring < 12; ring += 1) for (let index = 0; index < Math.max(1, ring * 8); index += 1) {
      const angle = (index / Math.max(1, ring * 8)) * Math.PI * 2, spot = { x: Math.round(middle.x + Math.cos(angle) * ring * 90), y: Math.round(middle.y + Math.sin(angle) * ring * 70) };
      // Clear of everything; an area may be around it, but its edge may not run through it.
      const clear = (item) => {
        const box = boxOf(item), inside = item.kind === "area" && spot.x > box.x && spot.y > box.y + 30 && spot.x + size.width < box.x + box.width && spot.y + size.height < box.y + box.height;
        return inside || spot.x >= box.x + box.width + 30 || spot.x + size.width + 30 <= box.x || spot.y >= box.y + box.height + 30 || spot.y + size.height + 30 <= box.y;
      };
      if (allItems(current).every(clear)) return spot;
    }
    return middle;
  };
  const remove = () => {
    if (selected.length) commit(removeItems(lab, selected));
    else if (cableId) commit(removeLinks(lab, [cableId]));
    else return;
    pick([]); setPanel(null); setResult(null);
  };
  const addCopies = (source, ids, shift) => {
    const { current } = labRef;
    if (current.devices.length + ids.filter((id) => deviceById(source, id)).length > MAX_DEVICES) { showToast?.(`A network can have ${MAX_DEVICES} machines.`, "error"); return; }
    const next = pasteItems(current, source, ids, shift);
    if (next.ids.length) { commit(next.lab); pick(next.ids); }
  };
  const duplicate = () => addCopies(labRef.current, selected, { x: 40, y: 40 });
  const copy = (event) => {
    if (!selected.length) return false;
    const text = allItems(lab).filter((item) => selected.includes(item.id)).map((item) => item.name || item.text || "Area").join("\n");
    event.clipboardData?.setData("text/plain", text);
    copied = { lab, ids: selected, text, times: 0 };
    return true;
  };
  /** Beside the machines that were copied; in another tab, in the middle of what is in view. */
  const paste = (event) => {
    if (!copied || event.clipboardData?.getData("text/plain").replace(/\r/g, "") !== copied.text) return false;
    copied.times += 1;
    const group = allItems(copied.lab).filter((item) => copied.ids.includes(item.id)), around = boundsOf(group);
    let shift = { x: 40 * copied.times, y: 40 * copied.times };
    if (!group.some((item) => hasItem(labRef.current, item.id))) {
      const area = stageRef.current.getBoundingClientRect(), { x, y, zoom } = viewRef.current;
      shift = { x: Math.round((area.width / 2 - x) / zoom - around.x - around.width / 2) + shift.x - 40, y: Math.round((area.height / 2 - y) / zoom - around.y - around.height / 2) + shift.y - 40 };
    }
    addCopies(copied.lab, copied.ids, shift);
    return true;
  };
  /* ---- areas and notes ---- */
  const begin = (mark) => { setDrawing(false); setSelected([]); setCableId(null); if (panel === "machine" || panel === "cable") setPanel(null); setDraft(mark); setEditing(mark.id); };
  const full = () => { if (marksOf(labRef.current).length < MAX_MARKS) return false; showToast?.(`A network can have ${MAX_MARKS} areas and notes.`, "error"); return true; };
  const round = (value) => Math.round(value / 10) * 10;
  /** With machines selected, an area goes around them; otherwise the next drag draws it. */
  const takeArea = () => {
    if (drawing) { setDrawing(false); return; }
    setCable(null); setPulled(null); setPinging(null); setResult(null);
    if (full()) return;
    const items = allItems(lab).filter((item) => selected.includes(item.id));
    if (items.length && !chosenMark) begin(newMark("area", areaAround(items))); else { pick([]); setDrawing(true); }
  };
  const placeMark = (kind, at) => {
    if (full()) return;
    const size = { width: 340, height: 220 };
    if (kind === "area") { begin(newMark("area", { x: round(at.x - size.width / 2), y: round(at.y - size.height / 2), ...size })); return; }
    begin(newMark("note", { x: round(at.x), y: round(at.y) }));
  };
  const takeNote = () => { setCable(null); setPulled(null); setPinging(null); placeMark("note", freeSpot(labRef.current, { width: 240, height: 50 })); };
  const rename = (id) => { setPart("settings"); setEditing(id); };
  /** Answers with what is wrong. `null` instead of a text leaves everything as it was. */
  const endEditing = (id, typed) => {
    const { current } = labRef, device = deviceById(current, id), stop = () => { setEditing((now) => (now === id ? null : now)); setDraft((now) => (now?.id === id ? null : now)); };
    if (device) {
      const done = typed === null ? { lab: current } : renameDevice(current, device, typed.trim());
      if (done.error) return done.error;
      stop(); commit(done.lab);
      return "";
    }
    const mark = draft?.id === id ? draft : markById(current, id);
    stop();
    if (!mark) return "";
    const text = typed === null ? mark.text : cleanText(mark.kind, typed);
    if (draft?.id === id) { if (text || mark.kind === "area") { commit(addMark(current, { ...mark, text })); pick([id]); } }
    else if (!text && mark.kind === "note") { commit(removeItems(current, [id])); pick([]); }
    else if (text !== mark.text) commit(patchItems(current, { [id]: { text } }));
    return "";
  };
  const onResize = (event, mark, side) => {
    if (event.button !== 0) return;
    event.stopPropagation(); event.preventDefault();
    const first = toWorld(event), right = mark.x + mark.width, bottom = mark.y + mark.height;
    let next = null;
    follow(event, {
      onMove: (move) => {
        const now = toWorld(move), dx = now.x - first.x, dy = now.y - first.y;
        const x = side.includes("w") ? Math.min(round(mark.x + dx), right - AREA_LEAST.width) : mark.x, y = side.includes("n") ? Math.min(round(mark.y + dy), bottom - AREA_LEAST.height) : mark.y;
        next = { x, y, width: side.includes("w") ? right - x : Math.max(AREA_LEAST.width, round(mark.width + dx)), height: side.includes("n") ? bottom - y : Math.max(AREA_LEAST.height, round(mark.height + dy)) };
        setMoved({ [mark.id]: next });
      },
      onEnd: (_, cancelled) => { setMoved(null); if (next && !cancelled) commit(patchItems(labRef.current, { [mark.id]: next })); },
    });
  };
  const save = async (kind) => {
    const name = (tabName || lab.title || "Network").replace(/[\\/:*?"<>|]+/g, "-");
    try {
      if (kind === "text") saveText(allConfigs(lab), `${name}.txt`, "text/plain");
      else {
        const picture = pictureSvg(lab, { dark: isDarkTheme, addresses, iconOf: (type) => stageRef.current.querySelector(`.nl-palette .is-${type} .nl-icon`)?.innerHTML || "" });
        if (kind === "svg") saveText(picture.svg, `${name}.svg`, "image/svg+xml"); else await savePicture(picture, `${name}.png`);
      }
      setPanel(null);
    } catch { showToast?.("The picture could not be made. Try SVG.", "error"); }
  };
  const start = (example) => {
    const before = !isEmptyLab(labRef.current);
    commit({ ...example.make(), title: labRef.current.title });
    setSelected([]); setCableId(null); setPanel(null); setPinging(null); setSessions({}); setRecords([]); setWatch(null);
    fit(false);
    if (before) setResult({ ok: true, text: `“${example.name}” is open. Undo brings your network back.` });
  };
  const setItUp = () => {
    const next = autoSetup(labRef.current);
    if (!next.changes.length) return;
    commit(next.lab);
    setDone(next.changes); setSelected([]); setCableId(null); setPinging(null); setPanel("setup");
  };
  const walk = () => {
    const steps = labTour(labRef.current);
    if (!steps.length) return;
    setSelected([]); setCableId(null); setPanel(null); setPinging(null); setCable(null); setPulled(null); setResult(null);
    fit(false, window.innerWidth < 700 ? 120 : 100);
    setTour({ steps, step: steps[0] });
  };
  const endTour = () => { flightId.current += 1; setFlight(null); setTour(null); };
  const showStep = (step) => {
    setTour((now) => (now ? { ...now, step } : now));
    flightId.current += 1; setFlight(null);
    const { play } = step;
    if (!play) return;
    const legs = play.lease ? play.lease.messages.map((message, index) => ({ steps: message.steps, label: message.name, tone: index % 2 ? "back" : "go" })) : play.names ? askLegs(play.names) : [{ steps: play.ping.there.steps, label: "Ping" }, { steps: play.ping.back.steps, label: "Answer", tone: "back" }];
    window.setTimeout(() => fly(legs), 350);
  };
  const walkRef = useRef(walk);
  walkRef.current = walk;
  useEffect(() => { const onTour = () => { if (active) walkRef.current(); }; window.addEventListener(TOUR_EVENT, onTour); return () => window.removeEventListener(TOUR_EVENT, onTour); }, [active]);

  // "Export" in the menu or Ctrl+Shift+E: the app would save the drawing behind this tab.
  const exportRef = useRef(null);
  exportRef.current = (format) => { if (lab.devices.length && format) save(format); else if (lab.devices.length) { setSelected([]); setCableId(null); setPanel("save"); } else showToast?.("There is nothing to save yet. Add a machine first."); };
  useEffect(() => { const onExport = (event) => { if (active) { event.preventDefault(); exportRef.current(event.detail?.format); } }; window.addEventListener(EXPORT_EVENT, onExport); return () => window.removeEventListener(EXPORT_EVENT, onExport); }, [active]);

  /* ---- pointer ---- */
  const follow = (event, { onMove, onEnd }) => {
    const { pointerId } = event;
    const move = (next) => { if (next.pointerId === pointerId) onMove(next); };
    const end = (next) => { if (next.pointerId !== pointerId) return; stop(); onEnd(next, next.type === "pointercancel"); };
    const stop = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
  };
  const deviceUnder = (event) => document.elementsFromPoint(event.clientX, event.clientY).find((item) => item.closest?.(".nl-device") && stageRef.current.contains(item))?.closest(".nl-device")?.dataset.id || null;

  const fingers = useRef(new Map());
  const onStageDown = (event) => {
    if (event.target.closest(".nl-device, .nl-cable-hit, .nl-zone, .nl-memo") && event.button === 0 && !drawing) return;
    if (event.button > 1) return;
    takeKeys(stageRef.current);
    event.preventDefault();
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const first = { x: event.clientX, y: event.clientY };
    let last = first, far = false;
    if ((event.shiftKey || drawing) && event.button === 0 && fingers.current.size === 1) {
      const from = toWorld(event), kept = selected;
      let area = null;
      follow(event, {
        onMove: (next) => { const to = toWorld(next); area = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), width: Math.abs(to.x - from.x), height: Math.abs(to.y - from.y) }; setBox(area); },
        onEnd: (_, cancelled) => {
          fingers.current.delete(event.pointerId);
          setBox(null);
          if (cancelled) return;
          if (drawing) {
            if (!area || area.width * viewRef.current.zoom < 24 || area.height * viewRef.current.zoom < 24) placeMark("area", from);
            else begin(newMark("area", { x: round(area.x), y: round(area.y), width: Math.max(AREA_LEAST.width, round(area.width)), height: Math.max(AREA_LEAST.height, round(area.height)) }));
            return;
          }
          if (!area) return;
          // An area counts only when all of it is in the box: the box is often drawn inside one.
          const inside = allItems(labRef.current).filter((item) => { const { x, y, width, height } = boxOf(item); return item.kind === "area" ? x >= area.x && y >= area.y && x + width <= area.x + area.width && y + height <= area.y + area.height : x < area.x + area.width && x + width > area.x && y < area.y + area.height && y + height > area.y; }).map((item) => item.id);
          pick([...new Set([...kept, ...inside])], false);
        },
      });
      return;
    }
    follow(event, {
      onMove: (next) => {
        const spots = fingers.current, before = [...spots.values()];
        spots.set(next.pointerId, { x: next.clientX, y: next.clientY });
        const after = [...spots.values()], box = stageRef.current.getBoundingClientRect(), current = viewRef.current;
        if (spots.size === 2) {
          const gap = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y) || 1, mid = ([a, b]) => ({ x: (a.x + b.x) / 2 - box.left, y: (a.y + b.y) / 2 - box.top });
          const [was, now] = [mid(before), mid(after)], zoom = clamp((current.zoom * gap(after)) / gap(before), MIN_ZOOM, MAX_ZOOM);
          setView({ zoom, x: now.x - ((was.x - current.x) / current.zoom) * zoom, y: now.y - ((was.y - current.y) / current.zoom) * zoom });
          far = true;
        } else {
          far ||= Math.hypot(next.clientX - first.x, next.clientY - first.y) > 4;
          if (far) setView({ ...current, x: current.x + next.clientX - last.x, y: current.y + next.clientY - last.y });
        }
        last = { x: next.clientX, y: next.clientY };
      },
      onEnd: () => { fingers.current.delete(event.pointerId); if (!far) { pick([]); if (panel === "machine" || panel === "cable") setPanel(null); } },
    });
  };

  /** A cable from `id` follows the pointer until it is put down on a machine. */
  const pull = (event, id) => {
    event.preventDefault();
    event.stopPropagation();
    window.clearTimeout(backTimer.current);
    const first = { x: event.clientX, y: event.clientY };
    const kind = cable || "auto";
    let far = false;
    const look = (next) => { const over = deviceUnder(next), target = over && over !== id ? over : null; return { from: id, ...toWorld(next), over: target, check: target ? checkConnection(labRef.current, { device: id }, { device: target }, kind) : null }; };
    follow(event, {
      onMove: (next) => { far ||= Math.hypot(next.clientX - first.x, next.clientY - first.y) > 5; if (far) setPulled(look(next)); },
      onEnd: (next, cancelled) => {
        const state = look(next);
        // A click takes the cable in hand: the next machine clicked gets the other end.
        if (!far && !cancelled) { finishOrStart(id); return; }
        if (cancelled || !state.over) { setPulled(null); return; }
        join(id, state.over, state);
      },
    });
  };
  const holding = pulled?.held ? pulled.from : null;
  const finishOrStart = (id) => {
    if (holding && holding !== id) { join(holding, id, { from: holding, ...centre(deviceById(labRef.current, id)) }); return; }
    if (holding === id) { setPulled(null); return; }
    setPulled({ from: id, held: true, ...centre(deviceById(labRef.current, id)) });
  };
  const join = (from, to, state) => {
    const next = connect(labRef.current, { device: from }, { device: to }, cable || "auto");
    if (next.error) {
      // It snaps back, and says why.
      setPulled({ ...state, held: false, back: true });
      backTimer.current = window.setTimeout(() => setPulled(null), 260);
      setResult({ ok: false, text: next.error, at: to });
      return;
    }
    setPulled(null);
    setResult(null);
    commit(next.lab);
  };

  const onDeviceDown = (event, id) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    takeKeys(stageRef.current);
    const mark = markById(labRef.current, id);
    if (cable || holding) { if (!mark) pull(event, id); return; }
    event.preventDefault();
    const add = event.shiftKey, ids = selected.includes(id) ? selected : add ? [...selected, id] : [id];
    const first = toWorld(event), origin = new Map(withInside(labRef.current, ids).map((item) => [item, deviceById(labRef.current, item) || markById(labRef.current, item)]));
    let spots = null;
    follow(event, {
      onMove: (next) => {
        const now = toWorld(next), dx = now.x - first.x, dy = now.y - first.y;
        if (!spots && Math.hypot(dx, dy) * viewRef.current.zoom < 4) return;
        spots = Object.fromEntries([...origin].map(([item, device]) => [item, { x: Math.round((device.x + dx) / 10) * 10, y: Math.round((device.y + dy) / 10) * 10 }]));
        setMoved(spots);
      },
      onEnd: (_, cancelled) => {
        setMoved(null);
        if (spots && !cancelled) { const { current } = labRef; commit(patchItems(current, spots)); return; }
        if (cancelled) return;
        if (pinging && !mark) {
          // The first machine sends; clicking the second one sends it.
          const next = !pinging.from || pinging.to ? { ...pinging, from: id, to: "" } : pinging.from === id ? pinging : { ...pinging, to: id };
          setPinging(next); setResult(null);
          if (next.to) sendPing(next);
          return;
        }
        pick(add ? (selected.includes(id) ? selected.filter((item) => item !== id) : ids) : [id]);
      },
    });
  };
  const onPaletteDown = (event, kind) => {
    if (event.button !== 0) return;
    const first = { x: event.clientX, y: event.clientY };
    let far = false;
    follow(event, {
      onMove: (next) => { far ||= Math.hypot(next.clientX - first.x, next.clientY - first.y) > 6; if (far) setGhost({ kind, x: next.clientX, y: next.clientY }); },
      onEnd: (next, cancelled) => {
        setGhost(null);
        if (cancelled || !far) return; // a click is handled by the button itself, also from the keyboard
        skipClick.current = true;
        window.setTimeout(() => { skipClick.current = false; }, 0);
        if (document.elementFromPoint(next.clientX, next.clientY)?.closest(".nl-head, .nl-corner, .nl-palette, .nl-panel")) return;
        const spot = toWorld(next);
        if (kind === "area" || kind === "note") { placeMark(kind, spot); return; }
        place(kind, { x: Math.round(spot.x - W / 2), y: Math.round(spot.y - H / 2) });
      },
    });
  };
  const skipClick = useRef(false);

  /* ---- keys ---- */
  useZoomKeys(active, (way) => zoomTo(way === "reset" ? 1 : viewRef.current.zoom * (way === "in" ? 1.2 : 1 / 1.2)));
  const keys = useRef(null);
  keys.current = (event) => {
    if (!active || event.defaultPrevented || tour) return;
    const typing = isTyping(event.target), mod = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
    const inside = event.target === document.body || stageRef.current.contains(event.target);
    if (!inside || typing || document.querySelector("[role=dialog][aria-modal=true]")) return;
    const own = (run) => { event.preventDefault(); event.stopPropagation(); run(); };
    if (event.key === "Escape") { if (drawing) own(() => setDrawing(false)); else if (pulled) own(() => setPulled(null)); else if (cable) own(() => setCable(null)); else if (pinging) own(() => { setPinging(null); setResult(null); }); else if (selected.length || shownPanel) own(() => { pick([]); setPanel(null); }); return; }
    if (mod && key === "z") { own(event.shiftKey ? redo : undo); return; }
    if (mod && key === "y") { own(redo); return; }
    if (mod && key === "d" && selected.length) { own(duplicate); return; }
    if (mod && key === "a") { own(() => pick(allItems(lab).map((item) => item.id))); return; }
    if (mod || event.altKey) return;
    if ((event.key === "Delete" || event.key === "Backspace") && (selected.length || cableId)) { own(remove); return; }
    if (event.key.startsWith("Arrow") && selected.length) {
      const step = event.shiftKey ? 50 : 10, dx = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0, dy = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
      own(() => commit(patchItems(lab, Object.fromEntries(withInside(lab, selected).map((id) => { const item = deviceById(lab, id) || markById(lab, id); return [id, { x: item.x + dx, y: item.y + dy }]; })))));
      return;
    }
    if (following && (event.key === "ArrowRight" || event.key === "ArrowLeft")) { own(() => watchPacket(following.id, watch.at + (event.key === "ArrowRight" ? 1 : -1))); return; }
    if (event.key === "F2" && (chosen || chosenMark)) { own(() => rename(selected[0])); return; }
    if (key === "c") own(() => { setDrawing(false); setCable(cable ? null : "auto"); });
    else if (key === "p") own(() => togglePing());
    else if (key === "1" && event.shiftKey || key === "!") own(() => fit());
    else if (key === "+" || key === "=") own(() => zoomTo(viewRef.current.zoom * 1.2));
    else if (key === "-") own(() => zoomTo(viewRef.current.zoom / 1.2));
    else if (key === "0") own(() => zoomTo(1));
  };
  useEffect(() => { const onKey = (event) => keys.current(event); window.addEventListener("keydown", onKey, true); return () => window.removeEventListener("keydown", onKey, true); }, []);
  const clipboard = useRef(null);
  clipboard.current = (event) => { if (tour) return false; if (event.type === "paste") return paste(event); const taken = copy(event); if (taken && event.type === "cut") remove(); return taken; };
  // The app's clipboard keys belong to the hidden canvas: here they would paste shapes nobody sees.
  useEffect(() => {
    const guard = (event) => {
      if (!active || isTyping(event.target)) return;
      event.stopPropagation();
      if (event.type !== "paste" && window.getSelection()?.toString()) return; // marked text, such as a configuration
      if (clipboard.current(event)) event.preventDefault();
    };
    for (const type of ["copy", "cut", "paste"]) window.addEventListener(type, guard, true);
    return () => { for (const type of ["copy", "cut", "paste"]) window.removeEventListener(type, guard, true); };
  }, [active]);
  const putDown = () => { setCable(null); setPulled(null); setPinging(null); setDrawing(false); };
  const togglePing = () => {
    setResult(null);
    if (pinging) { setPinging(null); return; }
    setCable(null); setPulled(null); setDrawing(false);
    if (panel === "machine" || panel === "cable") setPanel(null);
    setSelected([]); setCableId(null);
    setPinging({ from: "", to: "", what: "ping" });
  };
  const openPanel = (name) => { if (watch) watchPacket(null); setPanel(shownPanel === name ? null : name); setSelected([]); setCableId(null); };

  const session = chosen ? sessions[chosen.id] || { state: newSession(chosen), lines: [], history: [] } : null;
  const views = chosen ? [["settings", "Settings"], ...(kindOf(chosen).role === "internet" ? [] : [["terminal", "Terminal"]])] : [];
  const shownPart = part === "config" && isCiscoLike(chosen) || views.some(([key]) => key === part) ? part : "settings";
  const from = pulled && deviceById(lab, pulled.from);
  const { past, future } = history.current;
  const following = shownPanel === "packets" && watch ? records.find((record) => record.id === watch.id) : null, stopHere = following?.stops[watch.at];
  const counts = useMemo(() => (shownPanel === "packets" ? totalsOf(records).links : null), [records, shownPanel]);

  const works = Boolean(pinging && result?.ok); // said in the same row
  const starting = isEmptyLab(lab) && !blank && !draft;
  const lit = useMemo(() => ({ links: new Set(result?.path?.map((step) => step.link)), devices: new Set(result?.path?.flatMap((step) => [step.from, step.to])) }), [result]);
  /** Port names only where someone is looking: they would cover every cable. */
  const portsShown = (link) => cableId === link.id || [link.a, link.b].some((end) => selected.includes(end.device) || stopHere?.device === end.device) || Boolean(tour && [link.a, link.b].some((end) => tour.step.text.includes(end.port)) && tour.step.show.includes(link.a.device) && tour.step.show.includes(link.b.device));

  // A panel that opens moves the network aside instead of covering it, and closing it brings the view back.
  const wide = shownPanel === "machine" && shownPart === "terminal", lastPanel = useRef("");
  useLayoutEffect(() => {
    const box = stageRef.current.getBoundingClientRect(), cover = panelRef.current?.getBoundingClientRect(), current = viewRef.current, name = `${shownPanel || ""}${wide}`, opened = lastPanel.current !== name;
    lastPanel.current = name;
    if (!cover) {
      const before = room.current;
      room.current = null;
      if (before && before.at === current && before.from !== current) glide(before.from);
      return;
    }
    if (box.width < 700) {
      const bottom = chosen ? box.top + current.y + (chosen.y + H) * current.zoom : 0;
      if (bottom > cover.top - 12) setView({ ...current, y: current.y - (bottom - cover.top + 24) });
      return;
    }
    const free = cover.left - box.left - 28, right = (device) => current.x + (device.x + W) * current.zoom, { devices } = labRef.current;
    const seen = opened ? devices.filter((device) => { const { x, y } = centre(device), at = { x: current.x + x * current.zoom, y: current.y + y * current.zoom }; return at.x > 0 && at.x < box.width && at.y > 0 && at.y < box.height; }) : [];
    if (chosen && !seen.includes(chosen)) seen.push(chosen);
    if (!seen.some((device) => right(device) > free)) return;
    const x1 = Math.min(...seen.map((device) => device.x)), x2 = Math.max(...seen.map((device) => device.x + W)), zoom = Math.min(current.zoom, (free - 24) / (x2 - x1));
    if (room.current?.at !== current) room.current = { from: current, at: current };
    // So many machines that they would become too small to read: then only the chosen one comes out from under the panel.
    if (zoom < Math.min(0.5, current.zoom)) { if (chosen && right(chosen) > free) glide({ ...current, x: current.x - (right(chosen) - free) }); return; }
    const y = (Math.min(...seen.map((device) => device.y)) + Math.max(...seen.map((device) => device.y + H))) / 2;
    glide({ zoom, x: free - x2 * zoom, y: current.y + y * (current.zoom - zoom) });
  }, [chosen?.id, shownPanel, wide]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (room.current && room.current.at === viewRef.current) lastViews.set(tabId, room.current.from); }, [tabId]);
  const labels = useMemo(() => cableLabels(lab, lines, { ports: portsShown, addresses, moved }), [lab, lines, addresses, moved, cableId, selected, stopHere, tour]); // eslint-disable-line react-hooks/exhaustive-deps
  const switchAddresses = () => { setAddresses(!addresses); try { localStorage.setItem(ADDRESSES_KEY, addresses ? "off" : "on"); } catch { /* only for now */ } };

  const marks = draft ? [...marksOf(lab), draft] : marksOf(lab);
  const drawMark = (mark) => <NetworkMark key={mark.id} mark={moved?.[mark.id] ? { ...mark, ...moved[mark.id] } : mark} selected={selected.includes(mark.id)} alone={chosenMark?.id === mark.id} editing={editing === mark.id} onDown={(event) => onDeviceDown(event, mark.id)} onResize={onResize} onEdit={() => rename(mark.id)} onPick={() => pick([mark.id])} onDone={(text) => endEditing(mark.id, text)} />;

  const tools = [
    ...(setup.changes.length ? [{ name: "Set it up for me", icon: "setup", title: "Fill in addresses, routes, DHCP and NAT where they are missing", run: setItUp }] : []),
    { name: "All problems", icon: "problems", title: "What is wrong or not set up yet", count: problems.length, serious: serious.length > 0, run: () => { setHushed(false); openPanel("problems"); } },
    { name: "Plan addresses", icon: "planner", title: "Subnetting, VLSM and supernetting", run: () => openPanel("planner") },
    { name: "Packets sent", icon: "packets", title: "What was sent, step by step", run: () => openPanel("packets") },
    { name: "Walk me through it", icon: "walk", disabled: !lab.devices.length, run: walk },
    { name: "Addresses on cables", icon: "cable", on: addresses, title: "Show the addresses of routers beside their ports", run: switchAddresses },
    null,
    { name: "Save as a picture or text", icon: "save", disabled: !lab.devices.length, run: () => openPanel("save") },
  ];

  return (
    <div ref={stageRef} className={`nl-root ${live?.locked ? "is-locked " : ""}${isDarkTheme ? "is-dark" : "is-light"}${raised ? " is-raised" : ""}${cable || holding ? " is-cabling" : ""}${drawing ? " is-drawing" : ""}${pinging ? " is-pinging" : ""}${shownPanel ? " has-panel" : ""}${shownPanel === "machine" && shownPart === "terminal" ? " has-terminal" : ""}${tour ? " is-touring" : ""}`} onPointerMove={holding ? (event) => { const spot = toWorld(event); setPulled((now) => (now?.held ? { ...now, ...spot } : now)); } : undefined}>
      <div className="nl-world-area" onPointerDown={onStageDown} onDoubleClick={(event) => { if (!event.target.closest(".nl-device, .nl-cable-hit, .nl-zone, .nl-memo")) fit(); }} style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${GRID * view.zoom * (view.zoom < 0.5 ? 2 : 1)}px ${GRID * view.zoom * (view.zoom < 0.5 ? 2 : 1)}px` }}>
        <div className="nl-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
          {marks.filter((mark) => mark.kind === "area").map(drawMark)}
          <svg className="nl-cables" width="1" height="1" aria-hidden="true">
            {lab.links.map((link) => {
              const line = lines.get(link.id), state = levels.get(link.id) || "good";
              return (
                <g key={link.id} className={`nl-cable is-${state} is-${link.media}${cableId === link.id ? " is-selected" : ""}${lit.links.has(link.id) ? " is-lit" : ""}${tour && !(tour.step.show.includes(link.a.device) && tour.step.show.includes(link.b.device)) ? " is-dim" : ""}`}>
                  <line className="nl-cable-hit" x1={line.from.x} y1={line.from.y} x2={line.to.x} y2={line.to.y} onPointerDown={(event) => { if (event.button === 0) { event.stopPropagation(); pickCable(link.id); } }} />
                  <line className="nl-cable-line" x1={line.from.x} y1={line.from.y} x2={line.to.x} y2={line.to.y} />
                  {counts?.get(link.id) && !following && <g className="nl-count" transform={`translate(${(line.from.x + line.to.x) / 2} ${(line.from.y + line.to.y) / 2})`}><rect x="-14" y="-10" width="28" height="20" rx="10" /><text textAnchor="middle" y="4">{counts.get(link.id)}</text></g>}
                  {labels.filter((item) => item.link === link.id).map((item) => <g key={item.device} className="nl-label" transform={`translate(${item.x} ${item.y})`}><rect x={-item.width / 2} y={-item.height / 2} width={item.width} height={item.height} rx="5" />{item.rows.map((row, index) => <text key={row} textAnchor="middle" y={13 - item.height / 2 + index * 14}>{row}</text>)}</g>)}
                </g>
              );
            })}
            {from && <line className={`nl-pull${pulled.check ? (pulled.check.ok ? " is-ok" : " is-no") : ""}${pulled.back ? " is-back" : ""}`} pathLength="1" x1={centre(from).x} y1={centre(from).y} x2={pulled.x} y2={pulled.y} />}
          </svg>
          {/* Below the machines, so that it goes into them and never covers a name. */}
          <svg className="nl-packets" width="1" height="1" aria-hidden="true"><g ref={packetRef} className={`nl-packet is-${flight?.tone || "go"}`} style={{ visibility: "hidden", display: flight ? undefined : "none" }}><circle r="7" /><g transform="translate(0 -20)"><rect x={-((flight?.label.length || 0) * 3.4 + 7)} y="-10" width={(flight?.label.length || 0) * 6.8 + 14} height="18" rx="6" /><text textAnchor="middle" y="3">{flight?.label}</text></g></g></svg>
          {lab.devices.map((device) => {
            const spot = moved?.[device.id] || device, address = shortAddress(device), trouble = shortProblem(problems, device.id);
            const target = pulled?.over === device.id && !pulled.back;
            return (
              <div key={device.id} data-id={device.id} role="button" tabIndex={0} aria-pressed={selected.includes(device.id)} aria-label={`${kindOf(device).label} ${device.name}${address ? `, ${address}` : ""}`}
                className={`nl-device is-${device.kind}${trouble ? ` has-${trouble.tone}` : ""}${lit.devices.has(device.id) ? " is-lit" : ""}${selected.includes(device.id) ? " is-selected" : ""}${target ? (pulled.check.ok ? " is-target" : " is-refused") : ""}${result && !result.ok && result.at === device.id ? " is-stop" : ""}${pinging?.from === device.id ? " is-from" : ""}${pinging?.to === device.id ? " is-to" : ""}${tour && !tour.step.show.includes(device.id) ? " is-dim" : ""}${stopHere?.device === device.id ? (stopHere.bad ? " is-stop is-here" : " is-here") : ""}`}
                style={{ transform: `translate(${spot.x}px, ${spot.y}px)`, width: W, height: H }} onPointerDown={(event) => onDeviceDown(event, device.id)} onDoubleClick={(event) => { if (!cable && !pinging) { if (event.target.closest(".nl-name")) { rename(device.id); return; } setPart(kindOf(device).role === "internet" ? "settings" : "terminal"); pick([device.id], true); } }}
                onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); if (cable || holding) finishOrStart(device.id); else pick([device.id], selected.includes(device.id)); } }}>
                <span className="nl-tile"><NetIcon name={device.kind} size={20} /></span>
                <span className="nl-words">{editing === device.id ? <NameEditor value={device.name} label={`Name of ${device.name}`} onDone={(text) => endEditing(device.id, text)} onWrong={(text) => showToast?.(text, "error")} /> : <strong className="nl-name" title={`${device.name} (double-click to rename)`}>{device.name}</strong>}<small title={trouble ? problems.filter((problem) => problem.device === device.id).map((problem) => problem.text).join("\n") : device.kind === "router" ? routerJobs(device.config).join(", ") || address : address}>{trouble?.text || address.replace(/\/24$/, "")}</small></span>
                {!pinging && ["top", "right", "bottom", "left"].map((side) => <span key={side} className={`nl-plug is-${side}`} title="Drag to another machine to connect" onPointerDown={(event) => { if (event.button === 0) pull(event, device.id); }} />)}
              </div>
            );
          })}
          {marks.filter((mark) => mark.kind === "note").map(drawMark)}
          {box && <div className="nl-marquee" style={{ left: box.x, top: box.y, width: box.width, height: box.height, borderWidth: 1.5 / view.zoom }} />}
        </div>
      </div>

      {pulled?.check && !pulled.check.ok && !pulled.back && <p className="nl-refusal" style={{ left: pulled.x * view.zoom + view.x, top: pulled.y * view.zoom + view.y }}>{pulled.check.reason}</p>}

      {starting && <NetworkStart onBlank={() => { blankTabs.add(tabId); setBlank(true); }} onOpen={start} />}
      {isEmptyLab(lab) && blank && !draft && !drawing && <p className="nl-empty">{oneBar ? "Click a machine below, or drag it here." : "Tap Add and choose a machine."} Then pull a cable from its edge to another machine.</p>}

      {oneBar && <div ref={dockRef} className="nl-palette is-parts" role="toolbar" aria-label="Machines">
        {Object.entries(KINDS).map(([kind, { label }]) => <button key={kind} type="button" className={`ob-part is-${kind}`} title={`Add a ${label}`.replace("a Internet", "the Internet")} onPointerDown={(event) => onPaletteDown(event, kind)} onClick={() => { if (!skipClick.current) place(kind); }}><NetIcon name={kind} size={20} /><span>{label}</span></button>)}
        <hr />
        <button type="button" aria-pressed={Boolean(cable)} className={`ob-part${cable ? " is-on" : ""}`} title="Cable (C)" onClick={() => { setCable(cable ? null : "auto"); setPulled(null); setPinging(null); setDrawing(false); }}><NetIcon name="cable" size={20} /><span>Cable</span></button>
        <hr />
        <button type="button" className={`ob-test${pinging ? " is-on" : ""}`} aria-pressed={Boolean(pinging)} disabled={!lab.devices.length} title="Send a ping, or open a web page (P)" onClick={togglePing}><NetIcon name={pinging ? "close" : "ping"} size={16} />{pinging ? "Stop" : "Test connection"}</button>
      </div>}
      {oneBar && !tour && <>
        <BoardDock label="Drawing tools" isDark={isDarkTheme} more={[{ label: "Tools", items: tools.filter(Boolean).map(({ name, ...tool }) => ({ ...tool, label: name, icon: <NetIcon name={tool.icon} size={18} /> })) }, { label: "Examples", items: EXAMPLES.map((example) => ({ label: example.name, note: example.about, run: () => start(example) })) }]} tools={[
          { id: "select", label: "Select", title: "Select (Esc)", icon: "select", on: !drawing && !cable && !pinging, run: putDown },
          { id: "area", label: "Area", title: selected.length && !chosenMark ? "Put an area around what is selected" : "Area: a box with a name, such as Office", icon: "frame", on: drawing, onPointerDown: (event) => onPaletteDown(event, "area"), run: () => { if (!skipClick.current) takeArea(); } },
          { id: "note", label: "Note", icon: "sticky-note", on: undefined, onPointerDown: (event) => onPaletteDown(event, "note"), run: () => { if (!skipClick.current) takeNote(); } },
        ]} />
        <FrameViewBar percent={Math.round(view.zoom * 100)} onUndo={past.length ? undo : null} onRedo={future.length ? redo : null} onResetZoom={() => zoomTo(1)} onFit={() => fit()} onFocus={onToggleZen} focused={isZen}
          panel={() => <ViewPanel><SwitchRow name="Addresses on cables" label="Addresses on cables" note="Beside the ports of routers" on={addresses} onChange={switchAddresses} /></ViewPanel>} />
      </>}
      {!oneBar && !tour && <PhoneNetwork empty={!lab.devices.length} starting={starting} tools={tools} mode={drawing ? "area" : cable ? "cable" : pinging ? "test" : "select"} onSelect={putDown}
        onCable={() => { const next = cable ? null : "auto"; putDown(); setCable(next); }} onTest={togglePing} onPlace={place} onArea={takeArea} onNote={takeNote} onExample={start} onUndo={past.length ? undo : null} onRedo={future.length ? redo : null} onFit={() => fit()} />}
      {tour && <NetworkTour steps={tour.steps} onStep={showStep} onClose={endTour} />}

      {!tour && !starting && <div className="nl-head">
        {drawing ? <div className="nl-row-bar nl-strip"><span>Drag a box around the machines.</span><button type="button" className="nl-btn" onClick={() => setDrawing(false)}>Cancel</button></div>
          : cable ? <div className="nl-row-bar nl-strip"><span>{holding ? `Now ${oneBar ? "click" : "tap"} the machine to connect ${deviceById(lab, holding)?.name} to.` : `${oneBar ? "Click" : "Tap"} two machines, or drag from one to the other.`}</span><Choice label="Kind of cable" value={cable} options={[["auto", "Auto", "The cable that fits"], ["copper", "Copper"], ["fibre", "Fibre"]]} onChange={setCable} /><button type="button" className="nl-btn" onClick={() => { setCable(null); setPulled(null); }}>Done</button></div>
          : pinging && result && !works ? null /* the answer below takes this row; closing it brings the choices back */
          : pinging ? (
            <form className={`nl-row-bar nl-strip${works ? " is-good" : ""}`} onSubmit={(event) => { event.preventDefault(); sendPing(); }}>
              {!oneBar && !works && <strong>{!pinging.from ? "Tap the first machine." : pinging.to ? "Ready to send." : "Now tap the machine to reach."}</strong>}
              <select className="nl-what" aria-label="What to send" value={pinging.what || "ping"} onChange={(event) => { setPinging({ ...pinging, what: event.target.value }); setResult(null); }}><option value="ping">Ping</option><option value="web">Web page</option></select>
              <label>from<select value={pinging.from} onChange={(event) => { setPinging({ ...pinging, from: event.target.value }); setResult(null); }}><option value="">{oneBar ? "click" : "tap"} a machine</option>{lab.devices.filter((device) => kindOf(device).role !== "switch").map((device) => <option key={device.id} value={device.id}>{device.name}</option>)}</select></label>
              <label>to<input list={`nl-targets-${tabId}`} placeholder="machine, address or name" spellCheck={false} value={deviceById(lab, pinging.to)?.name ?? pinging.to} onChange={(event) => { setPinging({ ...pinging, to: event.target.value }); setResult(null); }} /></label>
              <datalist id={`nl-targets-${tabId}`}>{lab.devices.filter((device) => mainAddress(device)).map((device) => <option key={device.id} value={device.name}>{mainAddress(device)}</option>)}</datalist>
              {works ? <><span className="nl-works" role="status" title={[result.text, ...(result.notes || [])].join("\n")}>It works{result.hops > 1 ? `, ${result.hops} steps on the way` : ""}.</span>{result.sent && <button type="button" className="nl-btn" onClick={() => followIt(result.sent)}>Step by step</button>}</> : <button type="submit" className="nl-btn is-main">Send</button>}
            </form>
          ) : chosen ? <SelectionBar icon={chosen.kind} kind={chosen.kind} name={chosen.name} onDuplicate={duplicate} onRemove={remove} views={views.map(([key, name]) => ({ name, icon: key, on: shownPanel === "machine" && (shownPart === key || (key === "settings" && shownPart === "config")), run: () => { if (shownPanel === "machine" && shownPart === key) setPanel(null); else { setPart(key); setPanel("machine"); } } }))} />
          : chosenMark ? <SelectionBar icon={chosenMark.kind} kind={chosenMark.kind} name={chosenMark.text.split("\n")[0] || "Area"} views={[{ name: chosenMark.kind === "area" ? "Rename" : "Edit", icon: "rename", on: undefined, run: () => rename(chosenMark.id) }]} onDuplicate={duplicate} onRemove={remove} />
          : selected.length ? <SelectionBar name={`${selected.length} ${selected.some((id) => markById(lab, id)) ? "things" : "machines"}`} views={[]} onDuplicate={duplicate} onRemove={remove} />
          : chosenCable ? <SelectionBar icon="cable" kind="cable" name={[chosenCable.a, chosenCable.b].map((end) => deviceById(lab, end.device)?.name).join(" – ")} views={[{ name: "Settings", icon: "settings", on: shownPanel === "cable", run: () => setPanel(shownPanel === "cable" ? null : "cable") }]} onRemove={remove} />
          : advice.length > 0 && !hushed && !result && !["problems", "setup", "packets"].includes(shownPanel) ? <NetworkAdvice items={advice} onFix={fix} onShow={showProblem} onSetUp={setItUp} onHide={() => setHushed(true)} /> : null}
        {result && !works && <div className={`nl-row-bar nl-result ${result.ok ? "is-good" : "is-bad"}`} role="status"><p>{result.text}{result.hops > 1 ? <small> {result.hops} steps on the way.</small> : null}{result.notes?.length ? <small> {result.notes.join(" ")}</small> : null}</p>{result.sent && <button type="button" className="nl-btn" onClick={() => followIt(result.sent)}>Step by step</button>}{result.fix && <button type="button" className="nl-btn is-main" onClick={() => fix(result.fix)}>{result.fix.label}</button>}<button type="button" className="nl-icon-btn" aria-label="Close" onClick={() => setResult(null)}><NetIcon name="close" size={14} /></button></div>}
      </div>}

      {shownPanel && (
        <aside ref={panelRef} className={`nl-panel${shownPanel === "machine" ? ` is-${chosen.kind}` : ""}${shownPanel === "machine" && shownPart === "terminal" ? " is-terminal" : ""}`} aria-label={shownPanel === "machine" ? chosen.name : shownPanel === "cable" ? "Cable" : { planner: "Addresses", problems: "Problems", setup: "Set up", packets: "Packets", save: "Save" }[shownPanel]}>
          <header>
            <h2>{shownPanel === "machine" ? <><NetIcon name={chosen.kind} />{chosen.name}</> : shownPanel === "cable" ? <><NetIcon name="cable" />Cable</> : shownPanel === "planner" ? <><NetIcon name="planner" />Addresses</> : shownPanel === "setup" ? <><NetIcon name="setup" />Set up for you</> : shownPanel === "packets" ? <><NetIcon name="packets" />Packets</> : shownPanel === "save" ? <><NetIcon name="save" />Save</> : <><NetIcon name="problems" />Problems</>}</h2>
            <button type="button" className="nl-icon-btn" aria-label="Close" title="Close (Esc)" onClick={() => { if (watch) watchPacket(null); setPanel(null); }}><NetIcon name="close" size={15} /></button>
          </header>
          <div className="nl-panel-body">
            {shownPanel === "machine" && shownPart === "settings" && <><DeviceProblems problems={problems.filter((problem) => problem.device === chosen.id)} onFix={fix} /><NetworkSettings key={chosen.id} lab={lab} device={chosen} commit={commit} onLease={askLease} onText={isCiscoLike(chosen) ? () => setPart("config") : null} focus={focus} /></>}
            {shownPanel === "machine" && shownPart === "terminal" && <NetworkTerminal lab={lab} device={chosen} session={session} onSession={(next) => setSessions((all) => ({ ...all, [chosen.id]: next }))} onRun={(done) => { commit(done.lab); if (done.ping) showPing(done.ping, chosen.id, done.names); else if (done.names) showNames(done.names, chosen.id); if (done.dhcp) showLease(done.dhcp, chosen.id); }} />}
            {shownPanel === "machine" && shownPart === "config" && <><button type="button" className="nl-link nl-back" onClick={() => setPart("settings")}>‹ Settings</button><ConfigText key={chosen.id} lab={lab} device={chosen} commit={commit} showToast={showToast} /></>}
            {shownPanel === "cable" && <CableSettings key={chosenCable.id} lab={lab} link={chosenCable} problems={problems.filter((problem) => problem.link === chosenCable.id)} commit={commit} onFix={fix} />}
            {shownPanel === "planner" && <AddressPlanner lab={lab} onApply={(next) => { commit(next); setResult({ ok: true, text: "Done. Undo brings the old settings back." }); }} />}
            {shownPanel === "save" && <ul className="nl-examples">{[["png", "Picture (PNG)", "For a document, a chat or a slide"], ["svg", "Picture (SVG)", "Stays sharp at every size"], ["text", "All configurations (text)", "The commands of every router and switch, and the addresses of the rest"]].map(([kind, name, about]) => <li key={kind}><button type="button" onClick={() => save(kind)}><strong>{name}</strong><small>{about}</small></button></li>)}</ul>}
            {shownPanel === "packets" && <NetworkPackets lab={lab} records={records} watch={watch} onWatch={watchPacket} onClear={() => setRecords([])} onPing={togglePing} onFix={fix} />}
            {shownPanel === "setup" && <><p>{serious.length ? "What was missing is filled in, but something is still wrong: see Problems." : "What was missing is filled in, and no problems are left."} Undo takes it all back.</p><ul className="nl-changes nl-done">{done.map((text) => <li key={text}>{text}</li>)}</ul></>}
            {shownPanel === "problems" && (problems.length ? <><ProblemList problems={serious} onFix={fix} onShow={showProblem} />{problems.length > serious.length && <><h3 className="nl-later">Not set up yet</h3><ProblemList problems={problems.filter((problem) => problem.level === "setup")} onFix={fix} onShow={showProblem} /></>}</> : <p className="nl-good">{lab.devices.length ? "Nothing is wrong." : "No machines yet."}</p>)}
          </div>
        </aside>
      )}
      {ghost && <div className="nl-ghost" style={{ left: ghost.x, top: ghost.y }}><NetIcon name={ghost.kind} size={26} /></div>}
    </div>
  );
}

const DeviceProblems = ({ problems, onFix }) => (problems.length ? <ProblemList problems={problems} onFix={onFix} /> : null);

/** The whole configuration as text, to copy or to replace by pasting one. */
function ConfigText({ lab, device, commit, showToast }) {
  const [pasted, setPasted] = useState("");
  const [report, setReport] = useState(null);
  const text = configText(device, { paste: true });
  return (
    <div className="nl-config">
      <div className="nl-box-head"><strong>Now</strong><button type="button" className="nl-link" onClick={() => navigator.clipboard.writeText(text).then(() => showToast?.("Configuration copied."), () => showToast?.("Could not copy. Select the text instead.", "error"))}>Copy</button></div>
      <pre tabIndex={0}>{text}</pre>
      <label className="nl-field">Paste a configuration<textarea className="nl-mono" rows={7} value={pasted} spellCheck={false} placeholder={"hostname R1\ninterface gi0/0\n ip address 192.168.1.1 255.255.255.0\n no shutdown"} onChange={(event) => setPasted(event.target.value)} /></label>
      <button type="button" className="nl-btn is-main" disabled={!pasted.trim()} onClick={() => { const done = runConfig(lab, device.id, pasted); commit(done.lab); setReport(done); if (!done.problems.length) setPasted(""); }}>Run these lines</button>
      {report && <div role="status">{report.applied > 0 && <p className="nl-good">{report.applied} {report.applied === 1 ? "line" : "lines"} applied.</p>}{report.problems.length > 0 && <><p className="nl-error">{report.problems.length} left out:</p><ul className="nl-left-out">{report.problems.map((item) => <li key={item.number}><code>{item.line.trim()}</code><small>Line {item.number}: {item.why.replace(/^% /, "")}</small></li>)}</ul></>}</div>}
    </div>
  );
}
