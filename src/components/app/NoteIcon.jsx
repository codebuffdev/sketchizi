const PATHS = {
  pin: "M14.5 3.5 20.5 9.5M15.5 4.5 11 9 6.5 10 14 17.5 15 13 19.5 8.5M10 14 4 20",
  expand: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7",
  shrink: "M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7",
};
export const NoteIcon = ({ name, filled = false }) => <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>;
