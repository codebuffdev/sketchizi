/**
 * Cloud Workspace button icons (top bar, next to the zoom badge): an archive box.
 *  - WorkspaceClosedIcon: closed box, while the workspace peek is closed
 *  - WorkspaceOpenIcon:   lid lifted, while the peek is open
 * Plain stroked SVGs drawn with `currentColor`, so both themes work.
 */
function Icon({ children }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function WorkspaceClosedIcon() {
  return (
    <Icon>
      <rect x="3" y="4" width="18" height="4.5" rx="1.3" />
      <path d="M5 8.5V18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5" />
      <path d="M10 12.5h4" />
    </Icon>
  );
}

export function WorkspaceOpenIcon() {
  return (
    <Icon>
      <path d="M3.4 7.6 19.8 4.3a1 1 0 0 1 1.2.8l.3 1.4a1 1 0 0 1-.8 1.2L4.1 11" />
      <path d="M5 11v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
      <path d="M10 14.5h4" />
    </Icon>
  );
}
