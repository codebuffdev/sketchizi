import { useIncomingFiles } from "../../devops/useIncomingFiles.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseDocument, stringify } from "yaml";
import { normalizeStudioDiagnostics } from "../../studio-validation/diagnostics.js";
import { convertComposeToKubernetes } from "../composeToKubernetes.js";
import { traceComposeDependencies } from "../composeDependencyTrace.js";
import { exploreComposeNetworkReachability } from "../composeNetworkReachability.js";
import { analyzeComposeReadiness, exportComposeReadinessReport, validateComposeDocument } from "../composeDocumentService.js";
import { updateComposeServiceImage } from "../composeYamlEdits.js";
import { parseComposeYaml } from "../composeYamlModel.js";
import { composeFacts, composeIcon } from "../composeDiagramScene.js";
import { groupFindings, summarizeGroups, worstByResource } from "../../studio-validation/findingGroups.js";
import StudioBack from "../../devops/StudioBack.jsx";
import StudioDiagram from "../../devops/StudioDiagram.jsx";
import { blockEnd, linesInWords } from "../../devops/studioLines.js";
import StudioSwitch from "../../devops/StudioSwitch.jsx";
import { CHARACTER_WIDTH, editorGutter, replaceEditorText, useStudioFontSize } from "../../devops/studioEditor.js";
import StudioFindings from "../../devops/StudioFindings.jsx";
import StudioTabs from "../../devops/StudioTabs.jsx";
import StudioDivider from "../../devops/StudioDivider.jsx";
import DiagramActions from "../../devops/DiagramActions.jsx";
import StudioCompare from "../../devops/compare/StudioCompare.jsx";
import { compareCompose } from "../composeComparison.js";
import { closeOnEscape } from "../../hud/popoverEscape.js";
import { readStudioDraft, suggestionPlacement, writeStudioDraft } from "../../devops/devopsStudio.js";
import "./docker-compose-studio.css";


const COMPOSE_COMPLETION_GROUPS = {
  root: ["name:", "services:", "networks:", "volumes:", "configs:", "secrets:", "include:", "profiles:"],
  service: ["image:", "build:", "container_name:", "command:", "entrypoint:", "ports:", "expose:", "environment:", "env_file:", "depends_on:", "healthcheck:", "volumes:", "networks:", "restart:", "working_dir:", "user:", "read_only:", "privileged:", "cap_add:", "cap_drop:", "security_opt:", "labels:", "logging:", "deploy:", "profiles:", "hostname:", "extra_hosts:", "dns:", "ulimits:", "sysctls:", "stop_grace_period:", "init:"],
  build: ["context:", "dockerfile:", "dockerfile_inline:", "args:", "target:", "cache_from:", "cache_to:", "network:", "ssh:", "secrets:", "additional_contexts:", "pull:", "no_cache:"],
  depends_on: ["condition:", "restart:", "required:"],
  healthcheck: ["test:", "interval:", "timeout:", "retries:", "start_period:", "start_interval:", "disable:"],
  networks: ["aliases:", "ipv4_address:", "ipv6_address:", "priority:", "gw_priority:", "interface_name:", "mac_address:"],
  volumes: ["type:", "source:", "target:", "read_only:", "bind:", "volume:", "tmpfs:", "consistency:"],
  ports: ["target:", "published:", "host_ip:", "protocol:", "mode:", "name:", "app_protocol:"],
  deploy: ["mode:", "replicas:", "endpoint_mode:", "labels:", "resources:", "restart_policy:", "placement:", "update_config:", "rollback_config:", "depends_on:", "replicas:"],
  resources: ["limits:", "reservations:"],
  limits: ["cpus:", "memory:", "pids:"],
  reservations: ["cpus:", "memory:", "devices:"],
  restart_policy: ["condition:", "delay:", "max_attempts:", "window:"],
  logging: ["driver:", "options:"],
  options: ["max-size:", "max-file:", "labels:", "env:"],
  configs: ["source:", "target:", "uid:", "gid:", "mode:"],
  secrets: ["source:", "target:", "uid:", "gid:", "mode:"],
  networks_root: ["driver:", "driver_opts:", "attachable:", "internal:", "ipam:", "enable_ipv6:", "external:", "name:", "labels:"],
  volumes_root: ["driver:", "driver_opts:", "external:", "name:", "labels:"],
  ipam: ["driver:", "config:", "options:"],
  environment: ["NODE_ENV:", "PORT:", "LOG_LEVEL:", "DATABASE_URL:", "REDIS_URL:"],
};
const COMPOSE_VALUE_COMPLETIONS = {
  restart: [["no", "Do not restart"], ["always", "Always restart"], ["on-failure", "Restart on failure"], ["unless-stopped", "Restart unless manually stopped"]],
  condition: [["service_started", "Dependency has started"], ["service_healthy", "Dependency is healthy"], ["service_completed_successfully", "Dependency completed successfully"]],
  driver: [["bridge", "Bridge network"], ["overlay", "Swarm overlay"], ["host", "Host network"], ["none", "No network driver"]],
  mode: [["replicated", "Replicated service"], ["global", "One task per node"], ["host", "Publish ports on each node"], ["ingress", "Swarm ingress routing"]],
  protocol: [["tcp", "TCP"], ["udp", "UDP"], ["sctp", "SCTP"]],
  read_only: [["true", "Read-only filesystem"], ["false", "Writable filesystem"]],
  privileged: [["true", "Privileged container"], ["false", "Unprivileged container"]],
  internal: [["true", "Internal network"], ["false", "External connectivity allowed"]],
  external: [["true", "Use an externally managed resource"], ["false", "Manage resource in this project"]],
  required: [["true", "Required dependency"], ["false", "Optional dependency"]],
  disable: [["true", "Disable healthcheck"], ["false", "Enable healthcheck"]],
  init: [["true", "Run an init process"], ["false", "No init process"]],
  pull: [["true", "Always pull image"], ["false", "Use local image if available"]],
  no_cache: [["true", "Disable build cache"], ["false", "Use build cache"]],
  endpoint_mode: [["vip", "Virtual IP"], ["dnsrr", "DNS round-robin"]],
};
function buildComposeCompletions(text, caret, force = false) {
  const lineStart = text.lastIndexOf("\n", Math.max(0, caret - 1)) + 1;
  const lineEndIndex = text.indexOf("\n", caret);
  const lineEnd = lineEndIndex < 0 ? text.length : lineEndIndex;
  const line = text.slice(lineStart, lineEnd);
  const before = text.slice(lineStart, caret);
  const indent = (line.match(/^\s*/) || [""])[0];
  const previousLines = text.slice(0, lineStart).split("\n");
  const currentIndent = indent.length;
  const previous = [...previousLines].reverse().find((value) => value.trim())?.trim() || "";
  const parentLine = [...previousLines].reverse().find((value) => {
    if (!value.trim()) return false;
    const lineIndent = (value.match(/^\s*/) || [""])[0].length;
    return lineIndent < currentIndent && /^[\s-]*[A-Za-z_][\w.-]*\s*:\s*(?:#.*)?$/.test(value);
  }) || "";
  const parent = (parentLine.trim().match(/(?:^|-\s*)([A-Za-z_][\w.-]*)\s*:/) || [])[1] || "";
  const trimmed = before.trim();
  let items = [];
  let replaceStart = lineStart + indent.length;
  let replaceEnd = caret;
  const add = (label, detail, insert = label) => items.push({ label, detail, insert });
  const valueKey = before.match(/^\s*([A-Za-z_][\w-]*):\s*(.*)$/);
  if (valueKey && COMPOSE_VALUE_COMPLETIONS[valueKey[1]]) {
    const key = valueKey[1];
    const valueStart = lineStart + before.indexOf(":") + 1 + (before.slice(before.indexOf(":") + 1).match(/^\s*/) || [""])[0].length;
    replaceStart = valueStart;
    COMPOSE_VALUE_COMPLETIONS[key].forEach(([value, detail]) => add(value, detail, value));
  } else {
    let choices;
    if (!indent && !trimmed) choices = COMPOSE_COMPLETION_GROUPS.root;
    else if (parent === "services") choices = ["# service-name:", "web:", "api:", "worker:", "database:", "redis:", "frontend:", "backend:"];
    else if (parent === "networks" && indent.length <= 2) choices = COMPOSE_COMPLETION_GROUPS.networks_root;
    else if (parent === "volumes" && indent.length <= 2) choices = COMPOSE_COMPLETION_GROUPS.volumes_root;
    else if (parent === "build") choices = COMPOSE_COMPLETION_GROUPS.build;
    else if (parent === "depends_on") choices = COMPOSE_COMPLETION_GROUPS.depends_on;
    else if (parent === "healthcheck") choices = COMPOSE_COMPLETION_GROUPS.healthcheck;
    else if (parent === "deploy") choices = COMPOSE_COMPLETION_GROUPS.deploy;
    else if (parent === "resources") choices = COMPOSE_COMPLETION_GROUPS.resources;
    else if (parent === "limits" || parent === "reservations") choices = COMPOSE_COMPLETION_GROUPS[parent];
    else if (parent === "restart_policy") choices = COMPOSE_COMPLETION_GROUPS.restart_policy;
    else if (parent === "logging") choices = COMPOSE_COMPLETION_GROUPS.logging;
    else if (parent === "options") choices = COMPOSE_COMPLETION_GROUPS.options;
    else if (parent === "ipam") choices = COMPOSE_COMPLETION_GROUPS.ipam;
    else if (parent === "environment" && /^-/.test(trimmed)) choices = ["- NODE_ENV=production", "- PORT=3000", "- DATABASE_URL=${DATABASE_URL}", "- REDIS_URL=${REDIS_URL}"];
    else if (parent === "environment") choices = COMPOSE_COMPLETION_GROUPS.environment;
    else if (parent === "networks" && indent.length > 2) choices = COMPOSE_COMPLETION_GROUPS.networks;
    else if (parent === "volumes" && indent.length > 2) choices = COMPOSE_COMPLETION_GROUPS.volumes;
    else if (parent === "ports") choices = COMPOSE_COMPLETION_GROUPS.ports;
    else if (parent === "configs") choices = COMPOSE_COMPLETION_GROUPS.configs;
    else if (parent === "secrets") choices = COMPOSE_COMPLETION_GROUPS.secrets;
    else {
      choices = COMPOSE_COMPLETION_GROUPS.service;
      if (!indent && trimmed) choices = COMPOSE_COMPLETION_GROUPS.root;
    }
    const siblingKeys = new Set(
      previousLines
        .filter((value) => {
          if (!value.trim()) return false;
          const lineIndent = (value.match(/^\s*/) || [""])[0].length;
          return lineIndent === currentIndent;
        })
        .map((value) => (value.trim().match(/^[- ]*([A-Za-z_][\w.-]*)\s*:/) || [])[1])
        .filter(Boolean)
    );
    choices = choices.filter((entry) => {
      const key = (entry.match(/^[- ]*([A-Za-z_][\w.-]*)\s*:/) || [])[1];
      return !key || !siblingKeys.has(key);
    });
    choices.forEach((entry) => add(entry, parent ? "Compose " + parent + " option" : "Docker Compose option", entry));
    if (!force && !trimmed && !previous.endsWith(":")) items = [];
  }
  const query = valueKey && COMPOSE_VALUE_COMPLETIONS[valueKey[1]] ? valueKey[2].trim() : trimmed.replace(/^[- ]+/, "");
  if (query) {
    items = items.filter((item) => item.label.toLowerCase().startsWith(query.toLowerCase()));
    if (!(valueKey && COMPOSE_VALUE_COMPLETIONS[valueKey[1]])) replaceStart = lineStart + indent.length;
    if (!force && items.some((item) => item.label.toLowerCase() === query.toLowerCase())) items = [];
  }
  if (!force && !items.length) return { items: [], replaceStart, replaceEnd };
  return { items: items.slice(0, 12), replaceStart, replaceEnd };
}

const STARTER = "name: ecommerce\nservices:\n  web:\n    image: nginx:1.27\n    ports:\n      - \"8080:80\"\n    depends_on:\n      api:\n        condition: service_healthy\n    networks: [frontend]\n  api:\n    build:\n      context: ./api\n    environment:\n      NODE_ENV: production\n      DATABASE_URL: ${DATABASE_URL}\n    depends_on:\n      database:\n        condition: service_healthy\n    networks: [frontend, backend]\n  database:\n    image: postgres:17\n    environment:\n      POSTGRES_DB: ecommerce\n      POSTGRES_USER: app\n      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}\n    volumes:\n      - database-data:/var/lib/postgresql/data\n    healthcheck:\n      test: [CMD-SHELL, \"pg_isready -U app -d ecommerce\"]\n      interval: 10s\n      timeout: 5s\n      retries: 5\n    networks: [backend]\nvolumes:\n  database-data: {}\nnetworks:\n  frontend: {}\n  backend:\n    internal: true\n";
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const namesOf = (value) => Array.isArray(value) ? value.map((item) => typeof item === "string" ? item : item?.source).filter(Boolean) : isRecord(value) ? Object.keys(value) : [];

const dependenciesOf = (service) => namesOf(service?.depends_on);

function highlightLine(line) {
  const indent = (line.match(/^ */) || [""])[0];
  const indentMarkup = Array.from({ length: Math.ceil(indent.length / 2) }, (_, depth) => <span className={"docker-yaml-indent-guide docker-yaml-indent-level-" + (depth % 6)} key={depth}>{indent.slice(depth * 2, depth * 2 + 2)}</span>);
  const trimmed = line.trimStart();
  if (!trimmed || trimmed.startsWith("#")) return <>{indentMarkup}<span className={trimmed.startsWith("#") ? "docker-yaml-comment" : ""}>{line.slice(indent.length)}</span></>;
  const match = line.slice(indent.length).match(/^(-\s+)?([^\s:#"'][^:]*)(:(?=\s|$)\s*)(.*)$/);
  if (!match) {
    const text = line.slice(indent.length);
    return <>{indentMarkup}<span className={/^-\s+["'].*["']$/.test(text.trim()) ? "docker-yaml-string" : "docker-yaml-value"}>{text}</span></>;
  }
  const [, listMarker = "", key, separator, value] = match;
  const valueClass = /^(true|false|null)$/i.test(value.trim()) ? "docker-yaml-literal" : /^-?\d+(?:\.\d+)?$/.test(value.trim()) ? "docker-yaml-number" : /^[\"'].*[\"']$/.test(value.trim()) ? "docker-yaml-string" : "docker-yaml-value";
  return <>{indentMarkup}<span className="docker-yaml-punctuation">{listMarker}</span><span className="docker-yaml-key">{key}</span><span className="docker-yaml-punctuation">{separator}</span><span className={valueClass}>{value}</span></>;
}

export default function DockerComposeStudio({ onClose, onCreateDiagram, onCompare, onSwitch, diagramTabs = [], blankStart = false, incomingFiles = null }) {
  const [comparing, setComparing] = useState(null); // what draws the comparison, once there is one
  const [yamlText, setYamlText] = useState(() => readStudioDraft("docker") ?? STARTER);
  const [savedYaml, setSavedYaml] = useState(STARTER);
  const [selectedService, setSelectedService] = useState(() => Object.keys(parseComposeYaml(yamlText).document?.services || {})[0] || "");
  const [fontSize, setFontSize] = useStudioFontSize();
  const [scrollTop, setScrollTop] = useState(0);
  const [shown, setShown] = useState(null); // { line, to, name, yaml }: the service picked on the left, until the YAML changes
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [workspaceTab, setWorkspaceTab] = useState("diagram");
  const [fileName, setFileName] = useState("compose.yaml");
  const [completion, setCompletion] = useState({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
  const [dismissedCompletionLine, setDismissedCompletionLine] = useState(null);
  const [completionPosition, setCompletionPosition] = useState({ top: 44, left: 60 });
  const fileInputRef = useRef(null);
  const editorRef = useRef(null);
  // parseComposeYaml never throws and returns one actionable sentence (with line/column) on failure.
  const parsed = useMemo(() => parseComposeYaml(yamlText), [yamlText]);
  const composeDoc = parsed.document;
  const conversion = useMemo(() => {
    if (!composeDoc) return { manifests: [], warnings: [], error: parsed.error };
    try { return { ...convertComposeToKubernetes(composeDoc), error: "" }; }
    catch (cause) { return { manifests: [], warnings: [], error: cause.message }; }
  }, [composeDoc, parsed.error]);
  const conversionYaml = conversion.manifests.map((manifest) => stringify(manifest, { aliasDuplicateObjects: false }).trimEnd()).join("\n---\n") + (conversion.manifests.length ? "\n" : "");
  const downloadConversion = () => {
    if (!conversion.manifests.length || conversion.error) return;
    const blob = new Blob([conversionYaml], { type: "application/yaml" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url; link.download = "sketchizi-kubernetes-preview.yaml";
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(url);
  };
  const serviceEntries = Object.entries(composeDoc?.services || {});
  const serviceNames = new Set(serviceEntries.map(([name]) => name));
  const selected = composeDoc?.services?.[selectedService];
  const volumes = Object.keys(composeDoc?.volumes || {});
  const networks = Object.keys(composeDoc?.networks || {});
  const validation = useMemo(() => composeDoc ? validateComposeDocument(composeDoc) : { valid: false, findings: [] }, [composeDoc]);
  const readiness = useMemo(() => composeDoc ? analyzeComposeReadiness(composeDoc) : null, [composeDoc]);
  // The checks and the readiness report overlap a little: each finding once.
  const diagnostics = useMemo(() => {
    const known = new Set(validation.findings.map((finding) => finding.code + finding.path));
    return normalizeStudioDiagnostics("docker-compose", [...validation.findings, ...(readiness?.findings || []).filter((finding) => !known.has(finding.code + finding.path))]);
  }, [validation.findings, readiness]);
  const checks = useMemo(() => summarizeGroups(groupFindings(diagnostics)), [diagnostics]);
  const worst = useMemo(() => worstByResource(diagnostics), [diagnostics]);
  const edges = serviceEntries.flatMap(([from, service]) => dependenciesOf(service).map((to) => ({ from, to, exists: serviceNames.has(to) })));
  const dependencyTrace = useMemo(() => {
    if (!composeDoc || !selectedService || !Object.hasOwn(composeDoc.services, selectedService)) return null;
    try { return traceComposeDependencies(composeDoc, selectedService); }
    catch { return null; }
  }, [composeDoc, selectedService]);
  const needed = [...new Set((dependencyTrace?.steps || []).map((step) => step.to))].filter((name) => name !== selectedService);
  const networkReachability = useMemo(() => {
    if (!composeDoc || !selectedService || !Object.hasOwn(composeDoc.services, selectedService)) return null;
    try { return exploreComposeNetworkReachability(composeDoc, selectedService); }
    catch { return null; }
  }, [composeDoc, selectedService]);
  const dirty = yamlText !== savedYaml;
  useEffect(() => { if (yamlText !== STARTER || readStudioDraft("docker") !== null) writeStudioDraft("docker", yamlText); }, [yamlText]);
  // Nothing is lost by closing: the YAML is still there when the studio is opened again.
  const close = useCallback(() => onClose?.(), [onClose]);

  // The app's shared Escape handler runs first; a listener of our own came after the canvas's, which took the key.
  const escapeRef = useRef(null);
  escapeRef.current = () => {
    if (completion.items.length) {
      const caret = editorRef.current?.selectionStart ?? 0;
      setDismissedCompletionLine(yamlText.lastIndexOf("\n", Math.max(0, caret - 1)) + 1);
      setCompletion({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
    } else close();
  };
  useEffect(() => closeOnEscape(() => escapeRef.current()), []);


  const updateCompletions = (text, caret, force = false) => {
    const lineStart = text.lastIndexOf("\n", Math.max(0, caret - 1)) + 1;
    if (force) setDismissedCompletionLine(null);
    else if (dismissedCompletionLine === lineStart) {
      setCompletion({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
      return;
    } else if (dismissedCompletionLine !== null) setDismissedCompletionLine(null);
    const editor = editorRef.current;
    if (editor) {
      const beforeCaret = text.slice(0, caret);
      const lineIndex = beforeCaret.split("\n").length - 1;
      const column = beforeCaret.length - beforeCaret.lastIndexOf("\n") - 1;
      const lineHeight = fontSize * 1.65;
      const shell = editor.parentElement;
      const shellWidth = shell?.clientWidth || editor.clientWidth;
      const popupWidth = Math.min(360, Math.max(220, shellWidth - 72));
      setCompletionPosition({
        ...suggestionPlacement(12 + lineIndex * lineHeight - editor.scrollTop, 12 + (lineIndex + 1) * lineHeight - editor.scrollTop, shell?.clientHeight || editor.clientHeight),
        left: Math.max(8, Math.min(shellWidth - popupWidth - 8, editorGutter(lineCount, fontSize) + 12 + column * fontSize * CHARACTER_WIDTH - editor.scrollLeft))
      });
    }
    const next = buildComposeCompletions(text, caret, force);
    setCompletion({ ...next, selectedIndex: 0 });
  };
  const applyCompletion = (item) => {
    const editor = editorRef.current;
    if (!editor || !item) return;
    const start = completion.replaceStart;
    const nextText = yamlText.slice(0, start) + item.insert + yamlText.slice(completion.replaceEnd);
    const nextCaret = start + item.insert.length;
    setError("");
    setNotice("");
    setCompletion({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
    replaceEditorText(editor, () => setYamlText(nextText), nextCaret);
  };
  const handleYamlKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.code === "Space") {
      event.preventDefault();
      updateCompletions(yamlText, event.currentTarget.selectionStart, true);
      return;
    }
    if (completion.items.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      setCompletion((current) => ({ ...current, selectedIndex: (current.selectedIndex + (event.key === "ArrowDown" ? 1 : current.items.length - 1)) % current.items.length }));
      return;
    }
    if (completion.items.length && (event.key === "Enter" || event.key === "Tab")) {
      event.preventDefault();
      applyCompletion(completion.items[completion.selectedIndex]);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      const caret = event.currentTarget.selectionStart;
      setDismissedCompletionLine(yamlText.lastIndexOf("\n", Math.max(0, caret - 1)) + 1);
      setCompletion({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
      return;
    }
    if (event.key === "Enter") {
      const editor = event.currentTarget;
      const before = yamlText.slice(0, editor.selectionStart);
      const line = before.slice(before.lastIndexOf("\n") + 1);
      const indentation = (line.match(/^\s*/) || [""])[0];
      const extraIndent = line.trim().endsWith(":") ? "  " : "";
      event.preventDefault();
      const inserted = "\n" + indentation + extraIndent;
      const nextText = yamlText.slice(0, editor.selectionStart) + inserted + yamlText.slice(editor.selectionEnd);
      const nextCaret = editor.selectionStart + inserted.length;
      replaceEditorText(editor, () => setYamlText(nextText), nextCaret);
      updateCompletions(nextText, nextCaret);
    }
  };

  const importYaml = async (event) => {
    const file = event.target.files?.[0]; event.target.value = ""; if (!file) return;
    try {
      const text = await file.text();
      const result = parseComposeYaml(text);
      if (!result.document) throw new Error(result.error);
      const value = result.document;
      const next = text.endsWith("\n") ? text : text + "\n";
      setYamlText(next); setSavedYaml(next); setSelectedService(Object.keys(value.services)[0] || ""); setFileName(file.name);
      setError(""); setNotice("Imported " + file.name + ". The full source YAML is retained in the editor.");
    } catch (cause) { setError("Import failed: " + (cause?.message || "Invalid Compose YAML")); setNotice(""); }
  };
  useIncomingFiles(incomingFiles, importYaml);
  const exportYaml = () => {
    if (!composeDoc) { setError(parsed.error || "Fix YAML before exporting."); return; }
    const blob = new Blob([yamlText.endsWith("\n") ? yamlText : yamlText + "\n"], { type: "text/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "compose.yaml"; anchor.click(); URL.revokeObjectURL(url);
    setSavedYaml(yamlText); setError(""); setNotice("compose.yaml exported directly from the editor; unsupported fields were not reconstructed or discarded.");
  };
  const exportReport = () => {
    if (!composeDoc) { setError(parsed.error || "Fix YAML before exporting a report."); return; }
    const blob = new Blob([exportComposeReadinessReport(composeDoc)], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
    anchor.href = url; anchor.download = (composeDoc.name || "compose") + "-preflight-report.md"; anchor.click(); URL.revokeObjectURL(url);
    setNotice("Static preflight report exported. No containers were started.");
  };
  const createDiagram = async (target) => {
    if (!composeDoc) { setError(parsed.error || "Fix YAML before creating a diagram."); return; }
    try { if (await onCreateDiagram?.(composeDoc, { target }) === false) return; setSavedYaml(yamlText); setError(""); setNotice("Diagram created from the current Compose YAML."); onClose?.(); }
    catch (cause) { setError(cause?.message || "Could not create the Compose diagram."); }
  };
  const addService = () => {
    if (!composeDoc) { setError(parsed.error); return; }
    let i = serviceEntries.length + 1; let name = "service-" + i;
    while (serviceNames.has(name)) name = "service-" + (++i);
    const yamlDocument = parseDocument(yamlText, { uniqueKeys: true });
    if (yamlDocument.errors.length) { setError(yamlDocument.errors[0].message); return; }
    yamlDocument.setIn(["services", name], { image: "nginx:alpine", restart: "unless-stopped" });
    setYamlText(String(yamlDocument));
    setSelectedService(name); setError(""); setNotice("Added " + name + " to the YAML.");
  };
  const updateSelectedServiceImage = (nextImage) => {
    if (!composeDoc || !selected || typeof nextImage !== "string") return;
    const image = nextImage.trim();
    if (!image) { setError("Service image cannot be empty."); return; }
    if (image === selected.image) return;
    try { setYamlText(updateComposeServiceImage(yamlText, selectedService, image)); }
    catch (cause) { setError(cause.message); return; }
    setError(""); setNotice("Updated " + selectedService + " image in YAML.");
  };
  /** Shows a service in the YAML, or another part of the file that a finding is about. */
  const showInYaml = (path) => {
    const editor = editorRef.current;
    const range = editor && parseDocument(yamlText, { uniqueKeys: true }).getIn(path, true)?.range;
    if (!range) return;
    const key = path[path.length - 1];
    const line = yamlText.lastIndexOf("\n", yamlText.lastIndexOf(key, range[0])) + 1;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(line, line);
    const number = yamlText.slice(0, line).split("\n").length - 1;
    editor.scrollTop = Math.max(0, (number - 2) * fontSize * 1.65);
    editor.scrollLeft = 0;
    editor.scrollIntoView({ block: "nearest" });
    setShown({ line: number, to: blockEnd(yamlText, number), name: key, path: path.join("."), yaml: yamlText });
  };
  const chooseService = (name) => { setSelectedService(name); setError(""); showInYaml(["services", name]); };
  const marked = shown?.yaml === yamlText ? shown : null;
  const highlighted = useMemo(() => yamlText.split("\n").map((line, i) => <span className={marked && i >= marked.line && i <= marked.to ? "docker-yaml-line devops-shown-line" : "docker-yaml-line"} key={i}>{highlightLine(line)}{"\n"}</span>), [yamlText, marked]);
  const lineCount = yamlText.split("\n").length;
  const lineNumbers = useMemo(() => Array.from({ length: lineCount }, (_, i) => <span key={i}>{i + 1}</span>), [lineCount]);

  const build = useMemo(() => (composeDoc && serviceEntries.length ? (scenes) => scenes.buildComposeScene(composeDoc) : null), [composeDoc]); // eslint-disable-line react-hooks/exhaustive-deps
  const createComparison = async (comparison, target) => {
    if (await onCompare?.("docker", comparison, { target }) === false) return false;
    onClose?.();
    return true;
  };

  return <div className="docker-studio-overlay docker-studio-k8s-layout" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className="docker-studio docker-studio-yaml-first" role="dialog" aria-modal="true" aria-labelledby="docker-studio-title">
      <header className="docker-studio-header docker-studio-header-compact">
        <h1 id="docker-studio-title" className="devops-sr-only">Docker Compose Studio</h1>
        <StudioBack studio="Docker Compose Studio" onClick={close} />
        <StudioSwitch active="docker" onSwitch={onSwitch} />
        <div className="docker-studio-toolbar-context" aria-label="Compose project summary">
          <span>{[[serviceEntries.length, "service"], [volumes.length, "volume"], [networks.length, "network"]].filter(([count], index) => count || !index).map(([count, noun]) => `${count} ${noun}${count === 1 ? "" : "s"}`).join(", ")}</span>
        </div>
        <div className="docker-studio-toolbar-actions" role="group" aria-label="Docker Compose actions">
          <input ref={fileInputRef} type="file" accept=".yaml,.yml,application/yaml,text/yaml" hidden onChange={importYaml} aria-label="Import Compose YAML"/>
          <button type="button" className="docker-studio-secondary" onClick={() => fileInputRef.current?.click()}>Import file</button>
          <button type="button" className="docker-studio-secondary" onClick={exportYaml} disabled={!composeDoc}>Export YAML</button>
          <DiagramActions prefix="docker-studio" comparing={workspaceTab === "compare" ? comparing || {} : null} tabs={diagramTabs} blankStart={blankStart} onCreate={createDiagram} disabled={!composeDoc || Boolean(parsed.error)} />
        </div>
      </header>
      <div className="docker-studio-k8s-workspace">
        <section className="docker-studio-yaml-pane" aria-label="Compose YAML editor">
          <div className="docker-studio-pane-heading"><div><h2>{fileName}</h2>{dirty && <em>Edited</em>}</div><span className="devops-where" role="status">{marked && linesInWords(marked.name, marked.line, marked.to)}</span></div>
          <div className="docker-studio-yaml-shell" style={{ "--ds-gutter": `${editorGutter(lineCount, fontSize)}px` }}><div className="docker-studio-yaml-gutter" aria-hidden="true" style={{ fontSize: fontSize + "px", lineHeight: 1.65 }}><div style={{ transform: "translateY(-" + scrollTop + "px)" }}>{lineNumbers}</div></div><pre className="docker-studio-yaml-highlight" aria-hidden="true" style={{ fontSize: fontSize + "px", lineHeight: 1.65 }}>{highlighted}</pre><textarea ref={editorRef} className="docker-studio-yaml-input" aria-label="Docker Compose YAML" spellCheck="false" autoCapitalize="off" autoCorrect="off" value={yamlText} style={{ fontSize: fontSize + "px", lineHeight: 1.65 }} onChange={(event) => { const nextText = event.target.value; setYamlText(nextText); setError(""); setNotice(""); updateCompletions(nextText, event.target.selectionStart); }} onKeyDown={handleYamlKeyDown} onClick={(event) => updateCompletions(yamlText, event.currentTarget.selectionStart)} onKeyUp={(event) => { if (completion.items.length && ["ArrowUp", "ArrowDown"].includes(event.key)) return; if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) updateCompletions(yamlText, event.currentTarget.selectionStart); }} onScroll={(event) => { setScrollTop(event.currentTarget.scrollTop); const pre = event.currentTarget.parentElement?.querySelector(".docker-studio-yaml-highlight"); if (pre) { pre.scrollTop = event.currentTarget.scrollTop; pre.scrollLeft = event.currentTarget.scrollLeft; } }} placeholder="Paste compose.yaml here…"/>{completion.items.length > 0 && <div className="docker-compose-yaml-completions" style={{ top: completionPosition.top, bottom: completionPosition.bottom, maxHeight: completionPosition.maxHeight, left: completionPosition.left }} role="listbox" aria-label="Compose YAML completions"><div className="docker-compose-yaml-completion-heading">Compose suggestions <kbd>↑</kbd><kbd>↓</kbd><kbd>Enter</kbd><kbd>Esc</kbd></div>{completion.items.map((item, index) => <button type="button" role="option" aria-selected={index === completion.selectedIndex} className={index === completion.selectedIndex ? "docker-compose-yaml-completion active" : "docker-compose-yaml-completion"} key={item.label} onMouseDown={(event) => event.preventDefault()} onClick={() => applyCompletion(item)}><strong>{item.label}</strong><small>{item.detail}</small></button>)}</div>}</div>
          <div className="docker-studio-yaml-status"><span>{lineCount} lines</span><span className="devops-key-hint">Ctrl+Space suggestions</span><div className="docker-studio-font-controls"><button type="button" onClick={() => setFontSize((size) => Math.max(10, size - 1))} disabled={fontSize <= 10} aria-label="Decrease YAML font size">A−</button><output>{fontSize}px</output><button type="button" onClick={() => setFontSize((size) => Math.min(20, size + 1))} disabled={fontSize >= 20} aria-label="Increase YAML font size">A+</button></div></div>
        </section>
        <StudioDivider />
        <aside className={"docker-studio-resource-pane studio-tab-" + workspaceTab} aria-label="Compose workspace details">
          <StudioTabs label="Docker Studio views" active={workspaceTab} onSelect={setWorkspaceTab} tabs={[
            { id: "diagram", label: "Diagram" }, { id: "services", label: "List" }, { id: "compare", label: "Compare" }, { id: "conversion", label: "Convert to K8s" },
          ]} checks={composeDoc ? checks : null} />
          {workspaceTab === "diagram" && <StudioDiagram build={build} selected={marked ? marked.path.replace(/^services\./, "service:").replace(/^volumes\./, "volume:") : ""} empty="Define services in YAML to see their containers here."
            nameOf={(id) => id.slice(id.indexOf(":") + 1)} problemOf={(id) => worst.get(id.replace(/^service:/, "services."))}
            onSelect={(id) => { const name = id.slice(id.indexOf(":") + 1); if (id.startsWith("service:")) chooseService(name); else showInYaml(["volumes", name]); }} />}
          {workspaceTab === "compare" && <StudioCompare id="docker" text={yamlText} onText={setYamlText} compare={compareCompose} accept=".yaml,.yml,application/yaml,text/yaml" onCreate={createComparison} onReady={setComparing}
            onOpen={({ open }) => { if (open[0] === "services") chooseService(open[1]); else showInYaml(open); }} />}
          {parsed.error && <div className="docker-studio-parse-error" role="alert"><strong>YAML needs attention</strong><p>{parsed.error}</p></div>}
          {!parsed.error && !serviceEntries.length && (workspaceTab === "services" || workspaceTab === "validation") && <div className="docker-studio-empty-check">Define services in YAML to see their containers here.</div>}
          {workspaceTab === "services" && <div className="devops-list-actions"><h3>Services <span>{serviceEntries.length}</span></h3><button type="button" className="docker-studio-secondary" onClick={addService} disabled={!composeDoc}>+ Service</button></div>}
          {workspaceTab === "services" && serviceEntries.length > 0 && <div className="devops-tiles" aria-label="Compose services">{serviceEntries.map(([name, service]) => {
            const about = composeFacts(service).join(" · ");
            const problem = worst.get("services." + name);
            return <article key={name} className={selectedService === name ? "devops-tile is-selected" : "devops-tile"}>
              <button type="button" className="devops-tile-main" onClick={() => chooseService(name)} aria-pressed={selectedService === name} title={name + "\n" + about}>
                <img src={composeIcon(name, service)} alt="" />
                <span><strong>{name}</strong><small>{about}</small></span>
                {problem && <i className={"is-" + problem} role="img" aria-label={problem === "error" ? "Has an error" : "Has a warning"} />}
              </button>
            </article>;
          })}</div>}
          {workspaceTab === "services" && selected && <section className="docker-studio-selected-details" aria-label={"Service inspector for " + selectedService}>
            <div className="docker-studio-selected-heading"><div><h3>{selectedService}</h3></div><button type="button" onClick={() => showInYaml(["services", selectedService])}>Edit YAML</button></div>
            <div className="docker-studio-inspector-grid">
              <label className="docker-studio-inspector-field"><strong>Image</strong><input key={selectedService + ":" + (selected.image || "")} aria-label={"Image for " + selectedService} defaultValue={selected.image || ""} placeholder="e.g. nginx:alpine" onBlur={(event) => updateSelectedServiceImage(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} /></label>
              <div className="docker-studio-inspector-field"><strong>Ports</strong><div className="docker-studio-inspector-value">{(Array.isArray(selected.ports) ? selected.ports : []).length ? selected.ports.map((port) => typeof port === "string" ? port : [port.published, port.target].filter(Boolean).join(" → ")).join(", ") : "No published ports"}</div></div>
              <div className="docker-studio-inspector-field"><strong>Depends on</strong><div className="docker-studio-chip-list">{dependenciesOf(selected).length ? dependenciesOf(selected).map((name) => <button type="button" key={name} className={serviceNames.has(name) ? "" : "missing"} onClick={() => { if (serviceNames.has(name)) setSelectedService(name); }}>{name}</button>) : <span className="docker-studio-inspector-muted">None</span>}</div></div>
              <div className="docker-studio-inspector-field"><strong>Networks</strong><div className="docker-studio-chip-list">{namesOf(selected.networks).length ? namesOf(selected.networks).map((name) => <span key={name}>{name}</span>) : <span className="docker-studio-inspector-muted">Default network</span>}</div></div>
              {namesOf(selected.volumes).length > 0 && <div className="docker-studio-inspector-field docker-studio-inspector-mounts"><strong>Mounts</strong><div className="docker-studio-detail-list">{namesOf(selected.volumes).map((value, i) => <span key={i}>{value}</span>)}</div></div>}
            </div>
          </section>}
          {workspaceTab === "services" && serviceEntries.length > 0 && <section className="devops-links devops-list-part" aria-label="Dependency path explorer">
            <h3>Starts after</h3>
            {!edges.length && <p className="devops-none">No service waits for another one (depends_on).</p>}
            <dl>{serviceEntries.filter(([, service]) => dependenciesOf(service).length).map(([name, service]) => <div key={name}>
              <dt>{name}</dt>
              <dd className="devops-chips">{dependenciesOf(service).map((to) => <button type="button" key={to} className={serviceNames.has(to) ? "" : "is-missing"} title={serviceNames.has(to) ? "Show " + to + " in the YAML" : to + " is not in this file"} onClick={() => chooseService(serviceNames.has(to) ? to : name)}>{to}</button>)}</dd>
            </div>)}</dl>
            <h3><label>Everything <select value={selected ? selectedService : ""} onChange={(event) => setSelectedService(event.target.value)} aria-label="Service to follow">{!selected && <option value="">…</option>}{serviceEntries.map(([name]) => <option key={name} value={name}>{name}</option>)}</select> needs and can reach</label></h3>
            {selected && <dl>
              <div><dt>Needs</dt><dd className="devops-chips">{needed.length ? needed.map((name) => <button type="button" key={name} className={serviceNames.has(name) ? "" : "is-missing"} onClick={() => { if (serviceNames.has(name)) chooseService(name); }}>{name}</button>) : <span>Nothing</span>}</dd></div>
              <div><dt>Same network</dt><dd className="devops-chips">{networkReachability?.peers.length ? networkReachability.peers.map((peer) => <button type="button" key={peer.name} title={"Shared: " + peer.sharedNetworks.join(", ")} onClick={() => chooseService(peer.name)}>{peer.name}</button>) : <span>No other service</span>}</dd></div>
            </dl>}
            {dependencyTrace?.warnings.map((warning) => <p key={warning} className="devops-link-warning" role="status">{warning}</p>)}
            {(volumes.length > 0 || networks.length > 0) && <><h3>Shared resources</h3><dl>
              {networks.length > 0 && <div><dt>Networks</dt><dd className="devops-chips">{networks.map((name) => <button type="button" key={name} onClick={() => showInYaml(["networks", name])}>{name}</button>)}</dd></div>}
              {volumes.length > 0 && <div><dt>Volumes</dt><dd className="devops-chips">{volumes.map((name) => <button type="button" key={name} onClick={() => showInYaml(["volumes", name])}>{name}</button>)}</dd></div>}
            </dl></>}
          </section>}
          {workspaceTab === "conversion" && !parsed.error && <section className="devops-convert" aria-label="Kubernetes conversion preview">
            <div className="devops-convert-head"><p>{conversion.manifests.length ? `${conversion.manifests.length} manifests. Nothing is deployed.` : "No service with an image to convert."}</p>
              {conversion.manifests.length > 0 && <button type="button" onClick={downloadConversion}>Download Kubernetes YAML</button>}</div>
            {conversion.error && <p className="devops-link-warning" role="alert">{conversion.error}</p>}
            {conversion.warnings.length > 0 && <details><summary>{conversion.warnings.length} things to check by hand</summary><ul>{conversion.warnings.map((warning, index) => <li key={warning.service + warning.field + index}><strong>{warning.service}: {warning.field}</strong> {warning.message}</li>)}</ul></details>}
            {conversion.manifests.length > 0 && <pre>{conversionYaml}</pre>}
          </section>}
          {workspaceTab === "validation" && <div className="devops-list-actions"><h3>What was checked</h3><button type="button" className="docker-studio-secondary" onClick={exportReport} disabled={!composeDoc}>Preflight report</button></div>}
          {workspaceTab === "validation" && composeDoc && <StudioFindings findings={diagnostics} nameOf={(path) => path.replace(/^services\./, "")} onOpen={(path) => { const at = path.split("."); if (at[0] === "services" && at.length > 1) chooseService(at.slice(1).join(".")); else showInYaml(at); }}>
            {readiness && <p className="devops-score"><strong>Readiness {readiness.readinessScore}/100</strong> {readiness.readinessGrade}{readiness.startupOrder.length > 1 && <span>Start order: {readiness.startupOrder.join(" → ")}</span>}</p>}
          </StudioFindings>}
        </aside>
      </div>
      {(error || notice) && <div className={error ? "docker-studio-message error" : "docker-studio-message"} role={error ? "alert" : "status"}>{error || notice}</div>}
    </section>
  </div>;
}
