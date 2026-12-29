import { focusVisibleCanvas } from "../canvas/presetShapeInsertion.js";
import { cpusScaleTraffic, hasMachine } from "./machine.js";
import { useEffect, useRef, useState } from "react";
import { ACCENTS, HEALTH_OVERRIDES, PROTOCOLS, getPrimitive, isAnnotationKind } from "./primitives.js";
import { formatRps } from "./trafficSimulator.js";
import { nodeYaml } from "./yamlPreview.js";

const DRAWER_TABS = [{ id: "config", label: "Settings" }, { id: "yaml", label: "Code" }];
const YAML_KINDS = [{ id: "k8s", label: "Kubernetes", file: "deployment.yaml" }, { id: "compose", label: "Compose", file: "docker-compose.yml" }];
import { Icon, PrimitiveIcon } from "./PrimitiveIcon.jsx";

const HEALTH_LABEL = { healthy: "Healthy", degraded: "Degraded", down: "Down" };
const STATUS_LABEL = { healthy: "Healthy", elevated: "Elevated", overloaded: "Overloaded", down: "Down" };

function Slider({ label, value, min, max, step = 1, format = (v) => v, onLive, onCommit, disabled }) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  const commit = () => onCommit(Number(local));
  return (
    <label className="sd-slider">
      <span>{label}<b className="sd-mono">{format(local)}</b></span>
      <input type="range" min={min} max={Math.max(max, local)} step={step} value={local} disabled={disabled}
        onChange={(e) => { setLocal(Number(e.target.value)); onLive(Number(e.target.value)); }}
        onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
    </label>
  );
}

/**
 * Selection UI, in two deliberately separate layers:
 *  1. A compact contextual pill under the studio bar, shown only while exactly one node/connector is selected:
 *       node:       [icon] Auth / IAM  |  Copies  |  Healthy · Degraded · Down  |  Settings ▾  | trash
 *       connector:  Connector          |  Solid · Dashed            |  Settings ▾ | trash
 *  2. The telemetry / YAML drawer on the right. It is CLOSED by default and opens only when the person clicks Settings.
 */
export default function ContextualInspectorDrawer({ selection, mode, simulation, simulate, actions, canEdit, open, tab, onTabChange, onOpenInspector, onClose, onOpenIconLibrary, hasUpstreamConnections = false }) {
  const [wide, setWide] = useState(false); // 380px default, 640px expanded; remembered while the studio is open
  const [yamlKind, setYamlKind] = useState(null); // null = follow the studio mode
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(copyTimer.current), []);
  const selectedId = selection?.item?.id;
  useEffect(() => { onTabChange("config"); setCopied(false); }, [selectedId, onTabChange]);

  const item = selection?.item || null;
  const isNode = selection?.kind === "node";
  const isEdge = selection?.kind === "edge";
  const isAnnotation = isNode && isAnnotationKind(item.kind); // Note / Section: label, colour and text only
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
        <aside id="sd-inspector-drawer" className={`sd-surface sd-drawer${wide ? " is-wide" : ""}${activeTab === "yaml" ? " is-yaml" : ""}`} aria-label="Telemetry and YAML">
          <header className="sd-drawer-head">
            <strong>{isNode ? item.label : isEdge ? `${item.protocol} connector` : "Settings"}</strong>
            <span className="sd-drawer-actions">
              <button type="button" className="sd-expand-btn" aria-pressed={wide} onClick={() => setWide((v) => !v)}
                title={wide ? "Back to the compact 380px drawer" : "Widen the drawer to 640px"}>
                <Icon name={wide ? "shrink" : "expand"} size={13} />{wide ? "Compact" : "Expand"}
              </button>
              <button type="button" className="sd-icon-btn" aria-label="Close inspector" title="Close" onClick={onClose}><Icon name="close" /></button>
            </span>
          </header>
          {isNode && !isAnnotation && (
            <div className="sd-inspector-tabs" role="tablist" aria-label="Inspector sections">
              {DRAWER_TABS.map((t) => (
                <button key={t.id} type="button" role="tab" id={`sd-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`sd-panel-${t.id}`}
                  className={tab === t.id ? "is-active" : ""} onClick={() => onTabChange(t.id)}>{t.label}</button>
              ))}
            </div>
          )}
          {!selection ? (
            <div className="sd-drawer-body sd-inspector-empty">
              <p>Select a part or a line to see its settings, live numbers and code.</p>
              <div className="sd-readouts">
                <div><small>Simulation</small><b className="sd-mono">{simulate ? "Running" : "Idle"}</b></div>
                <div><small>Selected item</small><b className="sd-mono">None</b></div>
              </div>
            </div>
          ) : isAnnotation ? (
            <div className="sd-drawer-body" role="tabpanel" id="sd-panel-config">
              <p className="sd-hint">{item.kind === "section" ? "A Section groups related components. It stays behind nodes and connectors and is not part of the simulation or the Compose / Kubernetes export." : "A Note annotates the diagram. It can be connected to a component, but it is not part of the simulation or the Compose / Kubernetes export."}</p>
              <div className="sd-field"><span>Color</span>
                <div className="sd-seg-mini" role="radiogroup" aria-label="Accent">
                  {ACCENTS.map((a) => <button key={a} type="button" role="radio" aria-checked={item.accent === a} aria-label={a} title={a} disabled={!canEdit}
                    className={`sd-swatch is-${a}${item.accent === a ? " is-active" : ""}`} onClick={() => patchNode({ accent: a })} />)}
                </div>
              </div>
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
              {isNode && <div className="sd-icon-assignment-row">
                <span>{item.customIcon?.name || "Standard icon"}</span>
                <button type="button" className="sd-icon-assign-btn" disabled={!canEdit}
                  onClick={() => onOpenIconLibrary?.(item)}>{item.customIcon ? "Change icon" : "Icon +"}</button>
                {item.customIcon && <button type="button" className="sd-icon-reset-btn" disabled={!canEdit}
                  onClick={() => patchNode({ customIcon: null })}>Reset icon</button>}
              </div>}
              {isNode ? (
                <>
                  <div className="sd-readouts">
                    <div><small>Requests/s</small><b className="sd-mono">{hasLiveTelemetry && telemetry ? formatRps(telemetry.incomingRps) : "—"}</b></div>
                    <div><small>Answer time</small><b className="sd-mono">{hasLiveTelemetry && telemetry ? (telemetry.p95Ms == null ? "—" : telemetry.p95Ms + "ms") : "—"}</b></div>
                    <div><small>In use</small><b className="sd-mono">{hasLiveTelemetry && telemetry ? (Number.isFinite(telemetry.utilization) ? Math.round(telemetry.utilization * 100) : "∞") + "%" : "—"}</b></div>
                    <div className={hasLiveTelemetry && telemetry ? "s-" + telemetry.status : ""}><small>Status</small><b className="sd-mono">{hasLiveTelemetry && telemetry ? STATUS_LABEL[telemetry.status] : "idle"}</b></div>
                  </div>
                  {!hasLiveTelemetry && <p className="sd-hint">Set its traffic below or press <b>Test traffic</b> in the top bar.</p>}
                  {!simulate && item.kind !== "client" && !hasUpstreamConnections && !(Number(item.manualRps) > 0) && (
                    <button type="button" className="sd-add-upstream" disabled={!canEdit || !actions.addUpstreamClient}
                      onClick={() => actions.addUpstreamClient?.(item.id)}>Add a client in front</button>
                  )}
                  <label className="sd-field"><span>Traffic of its own (requests/s)</span>
                    <input aria-label="Traffic of its own" type="number" min="0" max="1000000000" step="100" value={item.manualRps ?? 0} disabled={!canEdit}
                      onChange={(event) => patchNode({ manualRps: Math.max(0, Number(event.target.value) || 0) }, true)}
                      onBlur={(event) => patchNode({ manualRps: Math.max(0, Number(event.target.value) || 0) })} />
                  </label>
                  <div className="sd-load-chips" role="group" aria-label="Traffic presets">
                    {[0, 1000, 5000, 10000, 25000].map((rps) => <button key={rps} type="button" disabled={!canEdit}
                      className={(item.manualRps ?? 0) === rps ? "is-active" : ""} aria-pressed={(item.manualRps ?? 0) === rps}
                      onClick={() => patchNode({ manualRps: rps })}>{rps === 0 ? "0" : formatRps(rps)}</button>)}
                  </div>
                  <label className="sd-field"><span>Answer time when idle (ms)</span>
                    <input aria-label="Answer time when idle" type="number" min="0.5" max="60000" step="0.5" value={item.baseLatencyMs ?? 25} disabled={!canEdit}
                      onChange={(event) => patchNode({ baseLatencyMs: Math.max(0.5, Number(event.target.value) || 0.5) }, true)}
                      onBlur={(event) => patchNode({ baseLatencyMs: Math.max(0.5, Number(event.target.value) || 0.5) })} />
                  </label>
                  <Slider label="Copies" value={item.replicas} min={0} max={20} disabled={!canEdit} onLive={(v) => patchNode({ replicas: v }, true)} onCommit={(v) => patchNode({ replicas: v })} />
                  <Slider label="One copy handles (requests/s)" value={item.capacityPerReplica} min={100} max={50000} step={100} disabled={!canEdit} format={(v) => formatRps(v)} onLive={(v) => patchNode({ capacityPerReplica: v }, true)} onCommit={(v) => patchNode({ capacityPerReplica: v })} />
                  {hasMachine(item.kind) && (
                    <div className="sd-field sd-machine" role="group" aria-label="Machine of one copy"><span>Machine of one copy</span>
                      <div>{[["cpu", "CPUs"], ["memory", "Memory (GB)"], ["disk", "Disk (GB)"]].map(([key, name]) => (
                        <label key={key}><span>{name}</span>
                          <input key={`${item.id}-${item.machine?.[key] ?? ""}`} aria-label={name} type="number" min="0" step="any" placeholder="–" defaultValue={item.machine?.[key] ?? ""} disabled={!canEdit}
                            onKeyDown={(event) => { if (event.key === "Enter") { event.currentTarget.blur(); focusVisibleCanvas(); } }}
                            onBlur={(event) => { if (Number(event.target.value) !== (item.machine?.[key] ?? 0)) patchNode({ machine: { [key]: Number(event.target.value) } }); }} />
                        </label>))}
                      </div>
                      <p className="sd-hint">{cpusScaleTraffic(item.kind) ? "Twice the CPUs, twice the requests one copy handles. Memory and disk don't change it." : "A cache works mostly on one CPU, so its size doesn't change how many requests it handles."}</p>
                    </div>
                  )}
                  {(item.kind === "redis" || item.kind === "cdn" || getPrimitive(item.kind)?.cache) && (
                    <Slider label="Cache hit rate" value={Math.round(item.cacheHitRate * 100)} min={0} max={100} disabled={!canEdit} format={(v) => `${v}%`} onLive={(v) => patchNode({ cacheHitRate: v / 100 }, true)} onCommit={(v) => patchNode({ cacheHitRate: v / 100 })} />
                  )}
                  <div className="sd-field"><span>Color</span>
                    <div className="sd-seg-mini" role="radiogroup" aria-label="Accent">
                      {ACCENTS.map((a) => <button key={a} type="button" role="radio" aria-checked={item.accent === a} aria-label={a} title={a} disabled={!canEdit}
                        className={`sd-swatch is-${a}${item.accent === a ? " is-active" : ""}`} onClick={() => patchNode({ accent: a })} />)}
                    </div>
                  </div>
                  <div className="sd-meta sd-mono"><span>{item.protocol}</span><span>:{item.port}</span><span>{item.image}</span></div>
                </>
              ) : isEdge ? (
                <>
                  <div className="sd-readouts">
                    <div><small>Requests/s</small><b className="sd-mono">{simulate && edgeLive ? formatRps(edgeLive.rps) : "—"}</b></div>
                    <div><small>Protocol</small><b className="sd-mono">{item.protocol}</b></div>
                  </div>
                  <label className="sd-field"><span>Protocol</span>
                    <select value={item.protocol} disabled={!canEdit} onChange={(e) => actions.updateEdge(item.id, { protocol: e.target.value })}>
                      {PROTOCOLS.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </label>
                </>
              ) : <p className="sd-hint">Select a System Design node or connector to inspect its configuration.</p>}
            </div>
          )}
        </aside>
      )}
    </>
  );
}
