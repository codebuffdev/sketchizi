import { ROLE_PRIVILEGES, USER_ROLES, canAccessFeature } from "../../config/privileges.js";

export function RolePill({ role }) {
  const privileges = ROLE_PRIVILEGES[role] || ROLE_PRIVILEGES.free;
  return <b className={`auth-role-pill auth-role-pill-${ROLE_PRIVILEGES[role] ? role : "free"}`} data-role={role}>{privileges.label}</b>;
}

/** Admin-only row with the Diagnostics and Usage & Quotas buttons (build details live in the diagnostics modal). Renders nothing for free and pro users. */
export function AdminBuildStrip({ role, onOpenDiagnostics, onOpenQuotas }) {
  if (role !== USER_ROLES.ADMIN || (!onOpenDiagnostics && !onOpenQuotas)) return null;
  const showQuotas = Boolean(onOpenQuotas) && canAccessFeature(role, "workspace.quotaInspector");
  return (
    <div className="auth-build-strip" role="group" aria-label="Admin tools">
      {onOpenDiagnostics && <button type="button" className="auth-build-copy auth-build-diagnostics" onClick={onOpenDiagnostics} aria-haspopup="dialog">Diagnostics ↗</button>}
      {showQuotas && <button type="button" className="auth-build-copy auth-build-diagnostics" onClick={onOpenQuotas} aria-haspopup="dialog">Usage &amp; Quotas ↗</button>}
    </div>
  );
}
