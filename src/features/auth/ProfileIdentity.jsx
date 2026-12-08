import { ROLE_PRIVILEGES, USER_ROLES } from "../../config/privileges.js";

export function RolePill({ role }) {
  const privileges = ROLE_PRIVILEGES[role] || ROLE_PRIVILEGES.free;
  return <b className={`auth-role-pill auth-role-pill-${ROLE_PRIVILEGES[role] ? role : "free"}`} data-role={role}>{privileges.label}</b>;
}

/** Admin-only row with the Diagnostics button (build details live in the diagnostics modal). Renders nothing for free and pro users. */
export function AdminBuildStrip({ role, onOpenDiagnostics }) {
  if (role !== USER_ROLES.ADMIN || !onOpenDiagnostics) return null;
  return (
    <div className="auth-build-strip" role="group" aria-label="Admin tools">
      <button type="button" className="auth-build-copy auth-build-diagnostics" onClick={onOpenDiagnostics} aria-haspopup="dialog">Diagnostics ↗</button>
    </div>
  );
}
