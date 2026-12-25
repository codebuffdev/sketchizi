import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFlushOnLeave } from "../../hooks/useFlushOnLeave.js";
import { TOUR_EVENT } from "../diagram-tour/tourEvent.js";
import NetIcon from "../network-lab/NetworkIcons.jsx";
import NetworkTour from "../network-lab/NetworkTour.jsx";
import "../network-lab/network-lab.css"; // the same colours, cards and buttons
import { CHAPTERS, chapterById } from "./chapters/index.js";
import { aiLabInWords, answer, changeSettings, clearCode, isNewer, openChapter, readAiLab, readSettings, setCode, setNotes, settingsOf, solve, workOf } from "./aiLabModel.js";
import { setAiLabDescriber } from "./newAiLab.js";
import ChapterMenu from "./parts/ChapterMenu.jsx";
import SidePanel from "./parts/SidePanel.jsx";
import { useTraining } from "./useTraining.js";
import "./ai-lab.css";

setAiLabDescriber(aiLabInWords);
const SAVE_MS = 600;
const SCREENS = Object.fromEntries(CHAPTERS.map((chapter) => [chapter.id, lazy(chapter.load)]));

function Newer({ isDarkTheme }) {
  return <div className={`nl-root ai-root ${isDarkTheme ? "is-dark" : "is-light"}`}><div className="ai-card ai-newer"><h2>This lab was made with a newer Sketchizi</h2><p>Reload the page to update. Until then nothing in this tab is changed.</p><button type="button" className="nl-btn is-main" onClick={() => window.location.reload()}>Reload</button></div></div>;
}

function AiLab({ newer, tabId, lab: stored, incoming, active, isDarkTheme, onChange, showToast }) {
  const [lab, setLabState] = useState(() => readAiLab(stored)), [tour, setTour] = useState(null), rootRef = useRef(null), panes = useRef(null);
  const chapter = chapterById(lab.chapter), section = lab.section, work = workOf(lab), Screen = SCREENS[chapter.id];

  /* ---- saving: this component owns the live copy; the tab gets it after a short pause and when it is left ---- */
  const labRef = useRef(lab), saveTimer = useRef(0), dirty = useRef(false), onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const flush = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    if (!dirty.current || newer.current) return; // a newer lab has arrived: this one may not replace it
    dirty.current = false;
    onChangeRef.current?.(labRef.current);
  }, [newer]);
  useEffect(() => flush, [flush]);
  useFlushOnLeave(flush);
  const change = useCallback((make) => {
    const next = make(labRef.current);
    if (next === labRef.current) return;
    labRef.current = next;
    setLabState(next);
    dirty.current = true;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flush, SAVE_MS);
  }, [flush]);
  // Another computer changed this lab; the place where someone is reading here stays.
  const arrived = useRef(incoming?.nonce);
  useEffect(() => {
    if (!incoming?.aiLab || incoming.nonce === arrived.current) return;
    arrived.current = incoming.nonce;
    change((now) => ({ ...readAiLab(incoming.aiLab), chapter: now.chapter, section: now.section, depth: now.depth }));
  }, [incoming, change]);

  /* ---- settings and training ---- */
  const settings = useMemo(() => settingsOf(lab), [lab]);
  const training = useTraining(tabId, chapter.runs.engine, chapter.runs.settings(settings), chapter.runs.perTick[settings.training.speed], active);
  const set = useCallback((group, patch) => change((now) => changeSettings(now, { [group]: patch || readSettings(chapterById(now.chapter).settings[group]) })), [change]);
  const apply = (changes, play = false) => {
    const next = changeSettings(labRef.current, changes), after = settingsOf(next), before = settingsOf(labRef.current), run = (all) => JSON.stringify(chapter.runs.settings(all));
    if (play) training.playNext(run(after) === run(before));
    change(() => next);
  };
  const go = (next) => { if (next !== section) { if (!chapter.runs.sections.includes(next)) training.pause(); change((now) => ({ ...now, section: next })); panes.current?.scrollTo?.({ top: 0 }); } };

  const places = useRef(new Map()); // the section that was open in each chapter
  const goChapter = (id) => { if (id === chapter.id) return; training.pause(); places.current.set(chapter.id, section); change((now) => openChapter(now, id, places.current.get(id))); };

  // Challenges check themselves: after every change and every picture of the training.
  const { picture } = training;
  useEffect(() => {
    if (tour) return;
    for (const challenge of chapter.challenges) {
      if (challenge.section !== section && !challenge.also?.includes(section)) continue;
      const { done, score } = challenge.check({ settings, run: picture });
      if (!done) continue;
      const before = workOf(labRef.current).challenges.find((item) => item.id === challenge.id);
      change((now) => solve(now, challenge.id, score));
      if (!before?.done) showToast?.(`Challenge solved: ${challenge.title}`, "success");
    }
  }, [settings, picture, section, chapter, change, showToast, tour]);

  /* ---- the tour ---- */
  const walk = () => { if (tour) return; training.pause(); setTour({ step: chapter.tour[0], from: section }); };
  const endTour = () => { const { from } = tour; setTour(null); training.pause(); change((now) => ({ ...now, section: from })); };
  const onStep = useCallback((step) => {
    setTour((now) => now && { ...now, step });
    change((now) => (now.section === step.section ? now : { ...now, section: step.section }));
    if (step.part) window.setTimeout(() => rootRef.current?.querySelector(".is-lit")?.scrollIntoView({ block: "nearest" }), 60);
  }, [change]);
  const walkRef = useRef(walk);
  walkRef.current = walk;
  useEffect(() => { const onTour = () => { if (active) walkRef.current(); }; window.addEventListener(TOUR_EVENT, onTour); return () => window.removeEventListener(TOUR_EVENT, onTour); }, [active]);

  const lit = tour?.step.part || "";
  const side = (explain) => (
    <SidePanel chapter={chapter} section={section} work={work} depth={lab.depth} explain={explain} isLit={lit === "side"} onDepth={(depth) => change((now) => ({ ...now, depth }))} onSection={go}
      onAnswer={(id, choice) => change((now) => answer(now, id, choice))} onShow={(question) => apply(question.show, question.play)}
      onChallenge={(challenge) => { training.reset(); apply(challenge.setup); }} onNotes={(notes) => change((now) => setNotes(now, notes))} />
  );
  return (
    <div ref={rootRef} className={`nl-root ai-root ${isDarkTheme ? "is-dark" : "is-light"}${tour ? " is-touring" : ""}`} aria-label="AI Lab">
      <div ref={panes} className="ai-panes" key={`${chapter.id}/${section}`}>
        <Suspense fallback={<div className="ai-card ai-stage" aria-busy="true" />}>
          <Screen section={section} settings={settings} set={set} apply={apply} training={training} isDarkTheme={isDarkTheme} side={side} lit={lit} work={work} answered={(id) => work.answers.some((item) => item.id === id)} setCode={(id, code) => change((now) => setCode(now, id, code))} clearCode={(id) => change((now) => clearCode(now, id))} />
        </Suspense>
      </div>
      {tour ? <NetworkTour steps={chapter.tour} onStep={onStep} onClose={endTour} /> : (
        <nav className="nl-bar ai-bar" aria-label={`Chapter: ${chapter.title}`}>
          <ChapterMenu chapters={CHAPTERS} chapter={chapter} onChoose={goChapter} />
          <hr />
          {chapter.sections.map((item, index) => <button key={item.id} type="button" aria-label={item.title} title={item.title} aria-current={section === item.id ? "page" : undefined} className={section === item.id ? "is-on" : ""} onClick={() => go(item.id)}><b>{index + 1}</b><span>{item.title}</span></button>)}
          <hr />
          <button type="button" title="Write it yourself" aria-label="Write it yourself" aria-current={section === "write" ? "page" : undefined} className={section === "write" ? "is-on" : ""} onClick={() => go("write")}><b>{"</>"}</b><span>Write it yourself</span></button>
          <button type="button" className="is-icon" title="Walk me through it" aria-label="Walk me through it" onClick={walk}><NetIcon name="walk" size={17} /></button>
        </nav>
      )}
    </div>
  );
}

export default function AiLabTab(props) {
  const newer = useRef(false);
  newer.current = isNewer(props.lab) || isNewer(props.incoming?.aiLab);
  return newer.current ? <Newer isDarkTheme={props.isDarkTheme} /> : <AiLab {...props} newer={newer} />;
}
