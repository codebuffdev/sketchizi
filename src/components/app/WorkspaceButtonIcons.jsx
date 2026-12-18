/**
 * Cloud Workspace button icons (top bar, next to the zoom badge).
 *  - WorkspaceClosedIcon: split pane (file list | preview) with a server, shown while the peek is closed.
 *  - WorkspaceOpenIcon:   stacked folders with a file tree and a server, shown while the peek is open.
 * Muted strokes use opacity so both themes keep working off `currentColor`.
 */
const MUTED = 0.5;

function ServerStack() {
  return (
    <g strokeWidth="1.3">
      <rect x="15" y="2.3" width="6.4" height="2.8" rx="0.9" />
      <rect x="15" y="5.1" width="6.4" height="2.8" rx="0.9" />
      <circle cx="16.5" cy="3.7" r="0.5" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="6.5" r="0.5" fill="currentColor" stroke="none" />
      <path d="M18.2 7.9v1.8M15.6 10.3h5.2" />
    </g>
  );
}

export function WorkspaceClosedIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {/* window, open at the top-right corner where the server sits */}
      <path d="M12.6 5H5.4A2.4 2.4 0 0 0 3 7.4v11.2A2.4 2.4 0 0 0 5.4 21h13.2a2.4 2.4 0 0 0 2.4-2.4V12.6" />
      {/* divider with the little pointer into the preview pane */}
      <path d="M10 5v7.4l-1.1 1.1L10 14.6V21" />
      {/* file list: highlighted row + muted rows */}
      <path d="M5.4 9.1h2.4" />
      <path d="M5.4 13.5h2" opacity={MUTED} />
      <path d="M5.4 17.4h2.4" opacity={MUTED} />
      {/* preview text */}
      <path d="M12.6 14.6h5.2M12.6 17.6h3.4" />
      <ServerStack />
    </svg>
  );
}

export function WorkspaceOpenIcon(props) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      {/* back folder (muted), peeking out above and to the right */}
      <path d="M5.4 6.6V6a1.4 1.4 0 0 1 1.4-1.4h2.4l1.4 1.6h2.4M18.8 12.4v5.4a1.6 1.6 0 0 1-1.6 1.6" opacity={MUTED} />
      {/* front folder, open at the top-right corner where the server sits */}
      <path d="M12.6 9.3H8.9L7.4 7.6H4.6A1.6 1.6 0 0 0 3 9.2v9.8A2 2 0 0 0 5 21h9.8a2 2 0 0 0 2-2v-6.6" />
      {/* file tree */}
      <path d="M6 12.6v5.6M6 15.4h1.3M6 18.2h1.3" opacity={MUTED} />
      <path d="M9 12.6h3.4M9 15.4h4.6M9 18.2h3.2" />
      <ServerStack />
    </svg>
  );
}
