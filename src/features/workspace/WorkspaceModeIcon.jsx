const ICONS = {
  canvas: {
    strokeWidth: 1.95,
    paths: ['<path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z" />'],
  },
  // Lucide "frame": crop-style crossing guides, same weight as the other mode glyphs.
  frames: {
    strokeWidth: 1.9,
    paths: [
      '<line x1="22" x2="2" y1="6" y2="6" />',
      '<line x1="22" x2="2" y1="18" y2="18" />',
      '<line x1="6" x2="6" y1="2" y2="22" />',
      '<line x1="18" x2="18" y1="2" y2="22" />',
    ],
  },
  // Branching network: one root fanning out to two children.
  thinking: {
    strokeWidth: 1.9,
    paths: [
      '<circle cx=\"5\" cy=\"12\" r=\"2.5\" />',
      '<circle cx=\"19\" cy=\"5.5\" r=\"2.5\" />',
      '<circle cx=\"19\" cy=\"18.5\" r=\"2.5\" />',
      '<path d=\"M7.3 11c4-.3 5-4.5 9.4-4.6M7.3 13c4 .3 5 4.5 9.4 4.7\" />',
    ],
  },
  // Notebook ("markdown" stays the stored name): rings on the left, lines of writing.
  markdown: {
    strokeWidth: 1.9,
    paths: [
      '<rect x="5" y="2.5" width="15.5" height="19" rx="2.5" />',
      '<path d="M2.5 7H7M2.5 12H7M2.5 17H7M11 8h5.5M11 12h5.5M11 16h3" />',
    ],
  },
  // A router: ways in and ways out.
  network: {
    strokeWidth: 1.9,
    paths: [
      '<circle cx="12" cy="12" r="9.5" />',
      '<path d="M12 10V5.5m0 0-2 2M12 5.5l2 2M12 14v4.5m0 0-2-2M12 18.5l2-2M5 12h4.5m0 0-2-2M9.5 12l-2 2M19 12h-4.5m0 0 2-2M14.5 12l2 2" />',
    ],
  },
  'system-design': {
    strokeWidth: 1.9,
    paths: [
      '<rect x="2" y="3" width="7" height="7" rx="1.5" />',
      '<rect x="15" y="14" width="7" height="7" rx="1.5" />',
      '<path d="M9 6.5h4.5a2 2 0 0 1 2 2V14" />',
    ],
  },
};

export function getWorkspaceModeIconMarkup(mode, className = '') {
  const icon = ICONS[mode] || ICONS.canvas;
  const modeClass = mode === 'system-design' ? 'system-design' : mode;
  return `<svg class="workspace-mode-icon workspace-mode-icon--${modeClass} ${className}" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${icon.strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon.paths.join('')}</svg>`;
}

export default function WorkspaceModeIcon({ mode = 'canvas', className = '' }) {
  const icon = ICONS[mode] || ICONS.canvas;
  return (
    <svg
      className={`workspace-mode-icon workspace-mode-icon--${mode} ${className}`.trim()}
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={icon.strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {mode === 'canvas' && <path d="M18.178 8c5.096 0 5.096 8 0 8-5.095 0-7.133-8-12.739-8-4.585 0-4.585 8 0 8 5.606 0 7.644-8 12.74-8z" />}
      {mode === 'frames' && <>
        <line x1="22" x2="2" y1="6" y2="6" />
        <line x1="22" x2="2" y1="18" y2="18" />
        <line x1="6" x2="6" y1="2" y2="22" />
        <line x1="18" x2="18" y1="2" y2="22" />
      </>}
      {mode === 'markdown' && <>
        <rect x="5" y="2.5" width="15.5" height="19" rx="2.5" />
        <path d="M2.5 7H7M2.5 12H7M2.5 17H7M11 8h5.5M11 12h5.5M11 16h3" />
      </>}
      {mode === 'thinking' && <>
        <circle cx="5" cy="12" r="2.5" />
        <circle cx="19" cy="5.5" r="2.5" />
        <circle cx="19" cy="18.5" r="2.5" />
        <path d="M7.3 11c4-.3 5-4.5 9.4-4.6M7.3 13c4 .3 5 4.5 9.4 4.7" />
      </>}
      {mode === 'network' && <>
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 10V5.5m0 0-2 2M12 5.5l2 2M12 14v4.5m0 0-2-2M12 18.5l2-2M5 12h4.5m0 0-2-2M9.5 12l-2 2M19 12h-4.5m0 0 2-2M14.5 12l2 2" />
      </>}
      {mode === 'system-design' && <>
        <rect x="2" y="3" width="7" height="7" rx="1.5" />
        <rect x="15" y="14" width="7" height="7" rx="1.5" />
        <path d="M9 6.5h4.5a2 2 0 0 1 2 2V14" />
      </>}
    </svg>
  );
}

export function getWorkspaceTabMode(tab) {
  if (tab?.type === "thinking" || tab?.mode === "thinking") return "thinking";
  if (tab?.type === "markdown" || tab?.mode === "markdown") return "markdown";
  if (tab?.type === "network" || tab?.mode === "network") return "network";
  if (tab?.type === "frames" || tab?.mode === "frames") return "frames";
  if (tab?.type === "system-design" || tab?.snapshot?.systemDesign?.active === true) return "system-design";
  return "canvas";
}
