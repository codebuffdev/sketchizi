/** Line drawings of the machines, in the weight of the app's other icons. */
const SHAPES = {
  pc: <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M9 20h6M12 16v4" /></>,
  server: <><rect x="4" y="3" width="16" height="7.5" rx="1.8" /><rect x="4" y="13.5" width="16" height="7.5" rx="1.8" /><path d="M7.5 6.800h.01M7.5 17.300h.01M11 6.800h5.500M11 17.300h5.5" /></>,
  switch: <><rect x="2.5" y="7" width="19" height="10" rx="2" /><path d="M6 13.800h.01M9 13.800h.01M12 13.800h.01M15 13.800h.01M18 13.800h.01M6 10.300h7" /></>,
  router: <><circle cx="12" cy="12" r="9" /><path d="M12 10V5.500m0 0L10.2 7.300M12 5.500l1.8 1.800M12 14v4.500m0 0-1.8-1.800M12 18.500l1.8-1.800M5.5 12H10m0 0L8.2 10.200M10 12l-1.8 1.800M18.5 12H14m0 0 1.8-1.800M14 12l1.8 1.8" /></>,
  internet: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3Z" /></>,
  cable: <><circle cx="5.5" cy="18.5" r="2.5" /><circle cx="18.5" cy="5.5" r="2.5" /><path d="M7.3 16.700c3-3-.8-6.2 2.2-9.200s6.3.2 7.2-.2" /></>,
  ping: <><path d="M4 12h12" /><path d="m12 7 5 5-5 5" /><circle cx="20.5" cy="12" r=".6" /></>,
  planner: <><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M12 4v16M12 12h9M16.5 12v8" /></>,
  problems: <><path d="M12 4 2.8 19.500h18.400L12 4Z" /><path d="M12 10v4.500M12 17h.01" /></>,
  undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></>,
  redo: <><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></>,
  fit: <path d="M4 9V5.500A1.5 1.5 0 0 1 5.5 4H9M15 4h3.500A1.5 1.5 0 0 1 20 5.500V9M20 15v3.500a1.5 1.5 0 0 1-1.5 1.500H15M9 20H5.500A1.5 1.5 0 0 1 4 18.500V15" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  trash: <path d="M4 7h16M9 7V4.500h6V7M6.5 7l.8 12.500h9.400L17.5 7" />,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M5.5 15.500v-9a2 2 0 0 1 2-2h9" /></>,
  walk: <><circle cx="12" cy="12" r="9" /><path d="M10 8.300v7.400l6-3.700z" /></>,
  packets: <><path d="M4 6h10M4 12h16M4 18h7" /><circle cx="18" cy="6" r="2" /><circle cx="15" cy="18" r="2" /></>,
  play: <path d="M7 4.500v15l12-7.500z" />,
  pause: <path d="M8 5v14M16 5v14" />,
  examples: <><rect x="3.500" y="4" width="7" height="7" rx="1.500" /><rect x="13.500" y="4" width="7" height="7" rx="1.500" /><rect x="3.500" y="14" width="7" height="6" rx="1.500" /><rect x="13.500" y="14" width="7" height="6" rx="1.500" /></>,
  setup: <><path d="m5 19 9.500-9.500M13 8l3 3" /><path d="M17.500 3.500v4M15.500 5.500h4M19.500 13v3M18 14.500h3M8.500 4v3M7 5.500h3" /></>,
  save: <path d="M12 4v11m0 0-4-4m4 4 4-4M5 19.500h14" />,
  settings: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.500" /><circle cx="8" cy="17" r="2.500" /></>,
  terminal: <><rect x="3" y="4.500" width="18" height="15" rx="2.500" /><path d="m7 9.500 3 2.500-3 2.500M13 15h4" /></>,
  tools: <path d="M5.500 12h.01M12 12h.01M18.500 12h.01" strokeWidth="2.800" />,
  plus: <path d="M12 5v14M5 12h14" />,
};
export default function NetIcon({ name, size = 18 }) {
  return <svg className="nl-icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SHAPES[name]}</svg>;
}
