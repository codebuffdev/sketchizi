/**
 * Cloud Workspace button icons (top bar, next to the zoom badge), from the supplied artwork:
 *  - closed: split pane (file list | preview) with a server, while the workspace peek is closed
 *  - open:   stacked folders with a file tree and a server, while the peek is open
 * The PNGs are alpha masks; the span paints them with `currentColor`, so both themes work.
 */
import closedMask from "../../assets/icons/workspace-closed.png";
import openMask from "../../assets/icons/workspace-open.png";

function MaskIcon({ src }) {
  const mask = `url("${src}") center / contain no-repeat`;
  return <span className="desktop-app-workspace-icon" style={{ WebkitMask: mask, mask }} aria-hidden="true" />;
}

export function WorkspaceClosedIcon() {
  return <MaskIcon src={closedMask} />;
}

export function WorkspaceOpenIcon() {
  return <MaskIcon src={openMask} />;
}
