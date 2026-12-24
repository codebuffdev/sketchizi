/** The icon of a studio, by its id in DEVOPS_STUDIOS. */
export default function StudioGlyph({ studio, className = "" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {studio === "docker"
        ? <><rect x="3" y="11" width="5" height="5" /><rect x="8" y="11" width="5" height="5" /><rect x="13" y="11" width="5" height="5" /><rect x="8" y="6" width="5" height="5" /><path d="M2 19.5c6 1.5 14 1.5 19-5" /></>
        : studio === "sql"
          ? <><ellipse cx="12" cy="6" rx="7.5" ry="3" /><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3" /></>
          : studio === "terraform"
            ? <path d="M7 19a4.500 4.500 0 0 1-.6-8.960 6 6 0 0 1 11.500 1A4 4 0 0 1 17.500 19z" />
            : studio === "actions"
              ? <><circle cx="6" cy="6" r="2.500" /><circle cx="18" cy="12" r="2.500" /><circle cx="6" cy="18" r="2.500" /><path d="M8.500 6H10a2 2 0 0 1 2 2v2a2 2 0 0 0 2 2h1.500M8.500 18H10a2 2 0 0 0 2-2v-2" /></>
        : <><circle cx="12" cy="12" r="6" /><circle cx="12" cy="12" r="1.5" /><path d="M12 3v7.5M12 13.5V21M4.2 7.5l6.5 3.75M13.3 12.75l6.5 3.75M4.2 16.5l6.5-3.75M13.3 11.25l6.5-3.75" /></>}
    </svg>
  );
}
