import { cpusScaleTraffic, hasMachine } from "./machine.js";
import { useEffect, useRef, useState } from "react";
import { ACCENTS, HEALTH_OVERRIDES, PROTOCOLS, getPrimitive, isAnnotationKind } from "./primitives.js";
import { NumberRow, SettingRow } from "./SettingRow.jsx";
import { formatRps, nodeCapacity } from "./trafficSimulator.js";
import { nodeYaml } from "./yamlPreview.js";

const MACHINE_ROWS = [["cpu", "CPUs", ""], ["memory", "Memory", "GB"], ["disk", "Disk", "GB"]];
const DRAWER_TABS = [{ id: "config", label: "Settings" }, { id: "yaml", label: "Code" }];
const YAML_KINDS = [{ id: "k8s", label: "Kubernetes", file: "deployment.yaml" }, { id: "compose", label: "Compose", file: "docker-compose.yml" }];
import { Icon, PrimitiveIcon } from "./PrimitiveIcon.jsx";

const HEALTH_LABEL = { healthy: "Healthy", degraded: "Degraded", down: "Down" };
const STATUS_LABEL = { healthy: "Healthy", elevated: "Nearly full", overloaded: "Full", down: "Down" };

/**
 * Selection UI, in two deliberately separate layers:
 *  1. A compact contextual pill under the studio bar, shown only while exactly one node/connector is selected:
 *       node:       [icon] Auth / IAM  |  Copies  |  Healthy · Degraded · Down  |  Settings ▾  | trash
 *       connector:  Connector          |  Solid · Dashed            |  Settings ▾ | trash
 *  2. The telemetry / YAML drawer on the right. It is CLOSED by default and opens only when the person clicks Settings.
 */
export default function ContextualInspectorDrawer({ selection, mode, simulation, simulate, actions, canEdit, open, tab, onTabChange, onOpenInspector, onClose, onOpenIconLibrary, hasUpstreamConnections = false }) {
  const [wide, setWide] = useState(false); // the Code tab can be widened; remembered while the studio is open
  const [yamlKind, setYamlKind] = useState(null); // null = follow the studio mode
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  const selectedId = selection?.item?.id;
  useEffect(() => { onTabChange("config"); setCopied(false); }, [selectedId, onTabChange]);

  // The panel must not hide the part it belongs to: the canvas moves aside, once the pointer is up.
  const drawerRef = useRef(null);
  const pointerDown = useRef(false);
  useEffect(() => {
    const down = () => { pointerDown.current = true; }, up = () => { pointerDown.current = false; };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", up, true);
    return () => { window.removeEventListener("pointerdown", down, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); };
  }, []);
  const revealNode = actions.revealNode;
  const nodeId = selection?.kind === "node" ? selectedId : null;
  const shownWide = wide && tab === "yaml";
  useEffect(() => {
    if (!open || !nodeId || !drawerRef.current || window.innerWidth <= 760) return undefined;
    // offsetWidth, not the rectangle on screen: the panel is still sliding in or growing.
    const reveal = () => {
      const panel = drawerRef.current;
      if (panel) revealNode?.(nodeId, (panel.offsetParent?.getBoundingClientRect().left ?? 0) + panel.offsetLeft);
    };
    if (!pointerDown.current) {
      const timer = window.setTimeout(reveal, 200);
      return () => window.clearTimeout(timer);
    }
    window.addEventListener("pointerup", reveal, { once: true });
    return () => window.removeEventListener("pointerup", reveal);
  }, [open, nodeId, tab, shownWide, revealNode]);

  const item = selection?.item || null;
  const isNode = selection?.kind === "node";
  const isEdge = selection?.kind === "edge";
  const isAnnotation = isNode && isAnnotationKind(item.kind); // Note / Section: label, colour and text only
  const isSource = isNode && item.kind === "client"; // it only sends
  const isCache = isNode && (item.kind === "redis" || item.kind === "cdn" || Boolean(getPrimitive(item.kind)?.cache));
  const telemetry = isNode ? simulation?.nodes[item.id] : null;
  const edgeLive = isEdge ? simulation?.edges[item.id] : null;
  const hasLiveTelemetry = Boolean(simulate || Number(telemetry?.incomingRps) > 0);
  const yamlMode = yamlKind || (mode === "compose" ? "compose" : "k8s");
  const yamlFile = YAML_KINDS.find((k) => k.id === yamlMode)?.file;
  const yamlText = isNode && !isAnnotation ? nodeYaml(yamlMode, item) || "# External node — no container image." : "";
  const activeTab = isNode ? tab : "config"; // connectors have no manifest, so no tabs
  const patchNode = (partial, transient = false) => actions.updateNodeMeta(item.id, partial, { transient });
  const copyYaml = async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(yamlText);
      else {
        const area = document.createElement("textarea");
        area.value = yamlText; area.setAttribute("readonly", ""); area.style.cssText = "position:fixed;opacity:0";
        document.body.appendChild(area); area.select(); document.execCommand("copy"); area.remove();
      }
      setCopied(true);
      window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1600);
    } catch { setCopied(false); }
  };

  return (
    <>
      {selection && <div className="sd-surface sd-pill-bar" role="toolbar" aria-label={isNode ? "Node options" : "Connector options"}>
        {isNode ? (
          <>
            {item.customIcon?.src ? <img className="sd-context-custom-icon" src={item.customIcon.src} alt={item.customIcon.name || ""} /> : <PrimitiveIcon kind={item.kind} accent={item.accent} />}
            <input className="sd-inline-input" aria-label="Label" value={item.label} maxLength={60} disabled={!canEdit}
              onChange={(e) => patchNode({ label: e.target.value }, true)} onBlur={(e) => patchNode({ label: e.target.value.trim() || item.label })} onKeyDown={(e) => e.stopPropagation()} />
            {isAnnotation && item.kind === "note" && (
              <input className="sd-inline-input sd-note-text-input" aria-label="Note text" placeholder="Note text" value={item.text || ""} maxLength={600} disabled={!canEdit}
                onChange={(e) => patchNode({ text: e.target.value }, true)} onBlur={(e) => patchNode({ text: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
            )}
            {!isAnnotation && <button type="button" className="sd-icon-assign-btn" disabled={!canEdit}
              title="Insert or change tech icon" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onOpenIconLibrary?.(item); }}>Icon +</button>}
            {!isAnnotation && item.customIcon && <button type="button" className="sd-icon-reset-btn" disabled={!canEdit}
              title="Reset to primitive icon" onClick={() => patchNode({ customIcon: null })}>Reset icon</button>}
          </>
        ) : (
          <span className="sd-pill-title">Connector</span>
        )}

        {isNode && !isAnnotation && <>
          <span className="sd-divider" aria-hidden="true" />
          <div className="sd-replica-stepper" role="group" aria-label="Replicas">
            <span>Copies</span>
            <button type="button" aria-label="Decrease replicas" disabled={!canEdit || item.replicas <= 0}
              onClick={() => patchNode({ replicas: Math.max(0, item.replicas - 1) })}>−</button>
            <b className="sd-mono">{item.replicas}</b>
            <button type="button" aria-label="Increase replicas" disabled={!canEdit || item.replicas >= 500}
              onClick={() => patchNode({ replicas: Math.min(500, item.replicas + 1) })}>+</button>
          </div>
        </>}

        <span className="sd-divider" aria-hidden="true" />

        {isAnnotation ? (
          <div className="sd-seg-mini" role="radiogroup" aria-label="Accent">
            {ACCENTS.map((a) => <button key={a} type="button" role="radio" aria-checked={item.accent === a} aria-label={a} title={a} disabled={!canEdit}
              className={`sd-swatch is-${a}${item.accent === a ? " is-active" : ""}`} onClick={() => patchNode({ accent: a })} />)}
          </div>
        ) : isNode ? (
          <div className="sd-seg-mini" role="radiogroup" aria-label="Health override">
            {HEALTH_OVERRIDES.map((h) => <button key={h} type="button" role="radio" aria-checked={item.health === h} disabled={!canEdit}
              className={`is-health-${h}${item.health === h ? " is-active" : ""}`} onClick={() => patchNode({ health: h })}>{HEALTH_LABEL[h]}</button>)}
          </div>
        ) : (
          <>
          <label className="sd-edge-protocol-wrap"><span>Protocol</span>
            <select className="sd-edge-protocol" aria-label="Protocol" value={item.protocol} disabled={!canEdit}
              onChange={(event) => actions.updateEdge(item.id, { protocol: event.target.value })}>
              {PROTOCOLS.map((protocol) => <option key={protocol} value={protocol}>{protocol}</option>)}
            </select>
          </label>
          <span className="sd-edge-line-label">Line</span>
          <div className="sd-seg-mini" role="radiogroup" aria-label="Line style">
            {["solid", "dashed"].map((s) => <button key={s} type="button" role="radio" aria-checked={item.lineStyle === s} disabled={!canEdit}
              className={item.lineStyle === s ? "is-active" : ""} onClick={() => actions.updateEdge(item.id, { lineStyle: s })}>{s}</button>)}
          </div>
          </>
        )}

        <span className="sd-divider" aria-hidden="true" />

        {!isAnnotation && <button type="button" className={`sd-pill-toggle${open ? " is-active" : ""}`} aria-expanded={open} aria-controls="sd-inspector-drawer"
          onClick={() => (open ? onClose() : onOpenInspector?.("config"))}>
          Settings<Icon name={open ? "chevronUp" : "chevronDown"} size={14} />
        </button>}
        <button type="button" className="sd-icon-btn is-danger" aria-label="Delete" title="Delete" disabled={!canEdit || !selection} onClick={actions.deleteSelection}>
          <Icon name="trash" />
        </button>
      </div>}

      {open && (
        <aside id="sd-inspector-drawer" ref={drawerRef} className={`sd-surface sd-drawer${activeTab === "yaml" ? " is-yaml" : ""}${wide && activeTab === "yaml" ? " is-wide" : ""}`} aria-label="Telemetry and YAML">
          <header className="sd-drawer-head">
            <strong>{isNode ? item.label : isEdge ? `${item.protocol} connector` : "Settings"}</strong>
            <span className="sd-drawer-actions">
              {activeTab === "yaml" && <button type="button" className="sd-icon-btn" aria-pressed={wide} aria-label={wide ? "Compact" : "Expand"} title={wide ? "Compact" : "Expand"}
                onClick={() => setWide((v) => !v)}><Icon name={wide ? "shrink" : "expand"} size={14} /></button>}
              {isNode && !isAnnotation && (
                <div className="sd-seg-mini" role="tablist" aria-label="Inspector sections">
                  {DRAWER_TABS.map((t) => (
                    <button key={t.id} type="button" role="tab" id={`sd-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`sd-panel-${t.id}`}
                      className={tab === t.id ? "is-active" : ""} onClick={() => onTabChange(t.id)}>{t.label}</button>
                  ))}
                </div>
              )}
              <button type="button" className="sd-icon-btn" aria-label="Close inspector" title="Close" onClick={onClose}><Icon name="close" /></button>
            </span>
          </header>
          {!selection ? (
            <div className="sd-drawer-body sd-inspector-empty">
              <p>Select a part or a line to see its settings, live numbers and code.</p>
            </div>
          ) : isAnnotation ? (
            <div className="sd-drawer-body" role="tabpanel" id="sd-panel-config">
              <p className="sd-hint">{item.kind === "section" ? "A Section groups related components. It stays behind nodes and connectors and is not part of the simulation or the Compose / Kubernetes export." : "A Note annotates the diagram. It can be connected to a component, but it is not part of the simulation or the Compose / Kubernetes export."}</p>
              <SettingRow name="Color">
                <div className="sd-colors" role="radiogroup" aria-label="Accent">
                  {ACCENTS.map((a) => <button key={a} type="button" role="radio" aria-checked={item.accent === a} aria-label={a} title={a} disabled={!canEdit}
                    className={`sd-swatch is-${a}${item.accent === a ? " is-active" : ""}`} onClick={() => patchNode({ accent: a })} />)}
                </div>
              </SettingRow>
            </div>
          ) : isNode && activeTab === "yaml" ? (
            <div className="sd-yaml-panel" role="tabpanel" id="sd-panel-yaml" aria-labelledby="sd-tab-yaml">
              <div className="sd-yaml-bar">
                <div className="sd-seg-mini" role="radiogroup" aria-label="Manifest format">
                  {YAML_KINDS.map((k) => (
                    <button key={k.id} type="button" role="radio" aria-checked={yamlMode === k.id} className={yamlMode === k.id ? "is-active" : ""} onClick={() => setYamlKind(k.id)}>{k.label}</button>
                  ))}
                </div>
                <span className="sd-yaml-file sd-mono">{yamlFile}</span>
                <button type="button" className={`sd-copy-btn${copied ? " is-done" : ""}`} onClick={copyYaml} aria-live="polite">
                  <Icon name={copied ? "check" : "copy"} size={13} />{copied ? "Copied" : "Copy YAML"}
                </button>
              </div>
              <pre className="sd-yaml sd-mono" tabIndex={0} aria-label="Live YAML preview">{yamlText}</pre>
            </div>
          ) : (
            <div className="sd-drawer-body" role={isNode ? "tabpanel" : undefined} id={isNode ? "sd-panel-config" : undefined} aria-labelledby={isNode ? "sd-tab-config" : undefined}>
              {isNode ? (
                <>
                  {hasLiveTelemetry && telemetry && item.kind !== "client" && (
                    <div className={`sd-live s-${telemetry.status}`}>
                      <b>{STATUS_LABEL[telemetry.status]}</b>
                      <span>{formatRps(telemetry.incomingRps)} of {formatRps(nodeCapacity(item))}/s{telemetry.p95Ms == null ? "" : ` · ${telemetry.p95Ms} ms`}</span>
                      <i style={{ "--used": `${Math.min(100, Number.isFinite(telemetry.utilization) ? telemetry.utilization * 100 : 100)}%` }} />
                    </div>
                  )}
                  {!isSource && <section>
                    <NumberRow key={`${item.id}-copies`} name="Copies" value={item.replicas} max={500} disabled={!canEdit} onSave={(v) => patchNode({ replicas: Math.round(v) })} />
                    <NumberRow key={`${item.id}-capacity`} name="One copy handles" unit="/s" value={item.capacityPerReplica} min={1} max={1_000_000} step={100} disabled={!canEdit} onSave={(v) => patchNode({ capacityPerReplica: v })} />
                    {isCache && <NumberRow key={`${item.id}-hits`} name="Cache hit rate" unit="%" value={Math.round(item.cacheHitRate * 100)} max={100} disabled={!canEdit} onSave={(v) => patchNode({ cacheHitRate: v / 100 })} />}
                  </section>}
                  {hasMachine(item.kind) && (
                    <section role="group" aria-label="Machine of one copy">
                      <h4>Machine of one copy</h4>
                      {MACHINE_ROWS.map(([key, name, unit]) => (
                        <NumberRow key={`${item.id}-${key}`} name={name} label={unit ? `${name} (${unit})` : name} unit={unit} value={item.machine?.[key]} optional placeholder="–" disabled={!canEdit} onSave={(v) => patchNode({ machine: { [key]: v } })} />
                      ))}
                      <p className="sd-hint">{cpusScaleTraffic(item.kind) ? "Twice the CPUs, twice the requests." : "More CPUs don't make a cache handle more."}</p>
                    </section>
                  )}
                  <section>
                    {!isSource && <NumberRow key={`${item.id}-latency`} name="Answer time when idle" unit="ms" value={item.baseLatencyMs ?? 25} min={0.5} max={60000} disabled={!canEdit} onSave={(v) => patchNode({ baseLatencyMs: v })} />}
                    <NumberRow key={`${item.id}-own`} name="Traffic of its own" unit="/s" value={item.manualRps ?? 0} max={1_000_000_000} step={1000} disabled={!canEdit} onSave={(v) => patchNode({ manualRps: Math.round(v) })} />
                  </section>
                  <section>
                    <SettingRow name="Color">
                      <div className="sd-colors" role="radiogroup" aria-label="Accent">
                        {ACCENTS.map((a) => <button key={a} type="button" role="radio" aria-checked={item.accent === a} aria-label={a} title={a} disabled={!canEdit}
                          className={`sd-swatch is-${a}${item.accent === a ? " is-active" : ""}`} onClick={() => patchNode({ accent: a })} />)}
                      </div>
                    </SettingRow>
                  </section>
                  {!simulate && !isSource && !hasUpstreamConnections && !(Number(item.manualRps) > 0) && (
                    <button type="button" className="sd-add-upstream" disabled={!canEdit || !actions.addUpstreamClient}
                      onClick={() => actions.addUpstreamClient?.(item.id)}>Add a client in front</button>
                  )}
                  <p className="sd-meta">{[item.protocol, `port ${item.port}`, String(item.image || "").startsWith("n/a") ? "" : item.image].filter(Boolean).join(" · ")}</p>
                </>
              ) : isEdge ? (
                <section>
                  {simulate && edgeLive && <SettingRow name="Traffic"><b>{formatRps(edgeLive.rps)}/s</b></SettingRow>}
                  <SettingRow name="Protocol">
                    <select aria-label="Protocol of the line" value={item.protocol} disabled={!canEdit} onChange={(e) => actions.updateEdge(item.id, { protocol: e.target.value })}>
                      {PROTOCOLS.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </SettingRow>
                </section>
              ) : <p className="sd-hint">Select a System Design node or connector to inspect its configuration.</p>}
            </div>
          )}
        </aside>
      )}
    </>
  );
}
