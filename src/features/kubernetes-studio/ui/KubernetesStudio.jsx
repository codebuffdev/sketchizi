import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseAllDocuments, stringify } from "yaml";
import { normalizeKubernetesManifest, parseKubernetesManifests, replaceManifestDocument } from "../kubernetesManifestModel.js";
import { normalizeStudioDiagnostics } from "../../studio-validation/diagnostics.js";
import { validateKubernetesResources } from "../validation/validateKubernetesResources.js";
import { readZipTextFiles } from "../zipBundleReader.js";
import { renderHelmBundle, renderKustomizeBundle } from "../browserBundleRenderer.js";
import { summarizeKubernetesSnapshot } from "../readOnlySnapshot.js";
import { inspectKubeLabDraft, KUBE_LAB_DRAFTS_KEY, kubeLabLessons, readKubeLabDrafts, servicePracticePods } from "../practice/kubeLab.js";
import { kubernetesFix } from "../kubernetesFixes.js";
import { summarizeGroups, groupFindings, worstByResource } from "../../studio-validation/findingGroups.js";
import KubeLabPanel from "./KubeLabPanel.jsx";
import ResourceList from "./ResourceList.jsx";
import "./kubernetes-studio.css";
import StudioSwitch from "../../devops/StudioSwitch.jsx";
import { CHARACTER_WIDTH, EDITOR_FONT_SIZE, editorGutter, replaceEditorText } from "../../devops/studioEditor.js";
import StudioFindings from "../../devops/StudioFindings.jsx";
import StudioTabs from "../../devops/StudioTabs.jsx";
import DiagramActions from "../../devops/DiagramActions.jsx";
import StudioCompare, { joinYamlFiles } from "../../devops/compare/StudioCompare.jsx";
import { compareKubernetes } from "../kubernetesComparison.js";
import { closeOnEscape } from "../../hud/popoverEscape.js";
import { readStudioDraft, suggestionPlacement, writeStudioDraft } from "../../devops/devopsStudio.js";

const COMPLETION_KINDS = [
  ["Pod", "v1"], ["Service", "v1"], ["Namespace", "v1"], ["ConfigMap", "v1"], ["Secret", "v1"],
  ["PersistentVolume", "v1"], ["PersistentVolumeClaim", "v1"], ["ServiceAccount", "v1"],
  ["Deployment", "apps/v1"], ["StatefulSet", "apps/v1"], ["DaemonSet", "apps/v1"], ["ReplicaSet", "apps/v1"],
  ["Job", "batch/v1"], ["CronJob", "batch/v1"], ["Ingress", "networking.k8s.io/v1"],
  ["NetworkPolicy", "networking.k8s.io/v1"], ["PodDisruptionBudget", "policy/v1"], ["Role", "rbac.authorization.k8s.io/v1"],
  ["RoleBinding", "rbac.authorization.k8s.io/v1"], ["ClusterRole", "rbac.authorization.k8s.io/v1"],
  ["ClusterRoleBinding", "rbac.authorization.k8s.io/v1"], ["HorizontalPodAutoscaler", "autoscaling/v2"],
  ["StorageClass", "storage.k8s.io/v1"], ["ResourceQuota", "v1"], ["LimitRange", "v1"],
];
const COMPLETION_API_VERSIONS = ["v1", "apps/v1", "batch/v1", "networking.k8s.io/v1", "rbac.authorization.k8s.io/v1", "autoscaling/v2", "storage.k8s.io/v1", "policy/v1"];

function highlightYaml(source, highlightedLine) {
  return source.split("\n").map((line, index) => {
    const commentIndex = line.indexOf("#");
    const content = commentIndex >= 0 ? line.slice(0, commentIndex) : line;
    const comment = commentIndex >= 0 ? line.slice(commentIndex) : "";
    const match = content.match(/^(\s*)(-\s+)?([A-Za-z_][\w.-]*)(\s*:\s*)(.*)$/);
    const indent = (content.match(/^ */) || [""])[0];
    const indentMarkup = Array.from({ length: Math.ceil(indent.length / 2) }, (_, depth) => <span className={"yaml-indent-guide yaml-indent-level-" + (depth % 6)} key={depth}>{indent.slice(depth * 2, depth * 2 + 2)}</span>);
    let rendered;
    if (match) {
      const [, , listMarker = "", key, separator, value] = match;
      const valueClass = /^(true|false|null|yes|no|on|off)$/i.test(value.trim())
        ? "yaml-token-literal"
        : /^-?\d+(?:\.\d+)?$/.test(value.trim())
        ? "yaml-token-number"
        : /^["'].*["']$/.test(value.trim())
        ? "yaml-token-string"
        : key === "kind" || key === "apiVersion"
        ? "yaml-token-type"
        : "yaml-token-value";
      rendered = <>{indentMarkup}<span className="yaml-token-punctuation">{listMarker}</span><span className="yaml-token-key">{key}</span><span className="yaml-token-punctuation">{separator}</span><span className={valueClass}>{value}</span>{comment ? <span className="yaml-token-comment">{comment}</span> : null}</>;
    } else {
      rendered = <>{indentMarkup}{content.slice(indent.length)}{comment ? <span className="yaml-token-comment">{comment}</span> : null}</>;
    }
    return <span className={`yaml-highlight-line${index === highlightedLine ? " k8s-lab-highlight" : ""}`} key={index}>{rendered}{"\n"}</span>;
  });
}

function buildCompletions(text, caret, force = false) {
  const lineStart = text.lastIndexOf("\n", Math.max(0, caret - 1)) + 1;
  const lineEndIndex = text.indexOf("\n", caret);
  const lineEnd = lineEndIndex < 0 ? text.length : lineEndIndex;
  const line = text.slice(lineStart, lineEnd);
  const beforeCaret = text.slice(lineStart, caret);
  const indent = (line.match(/^\s*/) || [""])[0];
  const previousLines = text.slice(0, lineStart).split("\n");
  const currentIndent = indent.length;
  const previousLine = [...previousLines].reverse().find((value) => value.trim())?.trim() || "";
  const parentLine = [...previousLines].reverse().find((value) => {
    if (!value.trim()) return false;
    const lineIndent = (value.match(/^\s*/) || [""])[0].length;
    return lineIndent < currentIndent && /^[\s-]*[A-Za-z_][\w.-]*\s*:\s*(?:#.*)?$/.test(value);
  }) || "";
  const parent = (parentLine.trim().match(/(?:^|-\s*)([A-Za-z_][\w.-]*)\s*:/) || [])[1] || "";
  const currentDocument = text.slice(0, caret).split(/^---\s*$/m).pop() || "";
  const kind = currentDocument.match(/^kind:\s*([A-Za-z]+)/m)?.[1] || "";
  let items = [];
  let replaceStart = lineStart + indent.length;
  let replaceEnd = caret;
  const add = (label, detail, insert) => items.push({ label, detail, insert });

  if (/^kind:\s*/.test(beforeCaret)) {
    const valueStart = lineStart + beforeCaret.indexOf(":") + 1;
    replaceStart = valueStart + (text.slice(valueStart, caret).match(/^\s*/) || [""])[0].length;
    replaceEnd = caret;
    COMPLETION_KINDS.forEach(([name, version]) => add(name, version, name));
  } else if (/^apiVersion:\s*/.test(beforeCaret)) {
    const valueStart = lineStart + beforeCaret.indexOf(":") + 1;
    replaceStart = valueStart + (text.slice(valueStart, caret).match(/^\s*/) || [""])[0].length;
    replaceEnd = caret;
    COMPLETION_API_VERSIONS.forEach((version) => add(version, "Kubernetes API version", version));
  } else if (/^\s*type:\s*/.test(beforeCaret) && kind === "Service") {
    const valueStart = lineStart + beforeCaret.indexOf(":") + 1;
    replaceStart = valueStart + (text.slice(valueStart, caret).match(/^\s*/) || [""])[0].length;
    ["ClusterIP", "NodePort", "LoadBalancer", "ExternalName"].forEach((value) => add(value, "Service type", value));
  } else if (/^\s*restartPolicy:\s*/.test(beforeCaret)) {
    const valueStart = lineStart + beforeCaret.indexOf(":") + 1;
    replaceStart = valueStart + (text.slice(valueStart, caret).match(/^\s*/) || [""])[0].length;
    ["Always", "OnFailure", "Never"].forEach((value) => add(value, "Pod restart policy", value));
  } else if (/^\s*protocol:\s*/.test(beforeCaret)) {
    const valueStart = lineStart + beforeCaret.indexOf(":") + 1;
    replaceStart = valueStart + (text.slice(valueStart, caret).match(/^\s*/) || [""])[0].length;
    ["TCP", "UDP", "SCTP"].forEach((value) => add(value, "Network protocol", value));
  } else if (/^\s*pathType:\s*/.test(beforeCaret)) {
    const valueStart = lineStart + beforeCaret.indexOf(":") + 1;
    replaceStart = valueStart + (text.slice(valueStart, caret).match(/^\s*/) || [""])[0].length;
    ["Prefix", "Exact", "ImplementationSpecific"].forEach((value) => add(value, "Ingress path matching", value));
  } else if (/^\s*kind:\s*$/.test(line) || /^\s*apiVersion:\s*$/.test(line)) {
    return { items: [], replaceStart, replaceEnd };
  } else if (/^\s*kind:\s*[^\s]+/.test(line) && beforeCaret.includes("kind:")) {
    return { items: [], replaceStart, replaceEnd };
  } else {
    const fieldGroups = {
      root: ["apiVersion:", "kind:", "metadata:", "spec:", "data:", "type:"],
      metadata: ["name:", "namespace:", "labels:", "annotations:"],
      spec: kind === "Deployment" || kind === "StatefulSet" || kind === "ReplicaSet"
        ? ["replicas:", "selector:", "template:", "strategy:", "minReadySeconds:"]
        : kind === "Service" ? ["type:", "selector:", "ports:", "sessionAffinity:"]
        : kind === "Pod" ? ["containers:", "initContainers:", "volumes:", "restartPolicy:", "serviceAccountName:", "nodeSelector:"]
        : kind === "Ingress" ? ["ingressClassName:", "rules:", "tls:", "defaultBackend:"]
        : ["selector:", "template:", "containers:", "ports:", "resources:", "type:", "accessModes:", "storageClassName:"],
      selector: ["matchLabels:", "matchExpressions:"],
      template: ["metadata:", "spec:"],
      containers: ["- name: app", "image:", "ports:", "env:", "resources:", "volumeMounts:", "command:", "args:"],
      ports: ["- port:", "targetPort:", "protocol:", "name:", "nodePort:"],
      labels: ["app:", "tier:", "component:"],
      resources: ["requests:", "limits:"],
      requests: ["cpu:", "memory:"],
      limits: ["cpu:", "memory:"],
      rules: ["- host:", "http:", "paths:"],
      http: ["paths:"],
      paths: ["- path:", "pathType:", "backend:"],
      backend: ["service:", "resource:"],
      service: ["name:", "port:"],
      volumes: ["- name:", "persistentVolumeClaim:", "configMap:", "secret:"],
      persistentVolumeClaim: ["claimName:"],
      data: ["APP_ENV:", "LOG_LEVEL:"],
      env: ["- name:", "value:", "valueFrom:"],
      valueFrom: ["configMapKeyRef:", "secretKeyRef:", "fieldRef:", "resourceFieldRef:"],
      configMapKeyRef: ["name:", "key:", "optional:"],
      secretKeyRef: ["name:", "key:", "optional:"],
      fieldRef: ["fieldPath:", "apiVersion:"],
      resourceFieldRef: ["containerName:", "resource:", "divisor:"],
    };
    let choices = fieldGroups[parent] || fieldGroups.root;
    // Avoid suggesting keys already present at this same YAML nesting level.
    // Only inspect siblings before the current line, so editing a key doesn't hide itself.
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
    if (beforeCaret.trim()) {
      const partial = beforeCaret.trim();
      if (/^[A-Za-z][\w-]*$/.test(partial)) {
        const match = choices.filter((entry) => entry.toLowerCase().startsWith(partial.toLowerCase()));
        if (match.length) choices = match;
      }
    }
    // Keep the full container-field completion set available instead of limiting
    // an empty container item to two example names.
    choices.forEach((entry) => add(entry, parent ? `Kubernetes ${parent} field` : "Kubernetes manifest field", entry));
    if (!force && !beforeCaret.trim() && !previousLine.endsWith(":")) items = [];
  }

  const isKindValue = /^kind:\s*/.test(beforeCaret);
  const isApiVersionValue = /^apiVersion:\s*/.test(beforeCaret);
  const isOtherValue = /^\s*(?:type|restartPolicy|protocol|pathType):\s*/.test(beforeCaret);
  const isValueCompletion = isKindValue || isApiVersionValue || isOtherValue;
  const query = isValueCompletion
    ? beforeCaret.slice(beforeCaret.indexOf(":") + 1).trim()
    : beforeCaret.trim().replace(/^[- ]+/, "");
  if (query) {
    items = items.filter((item) => item.label.toLowerCase().startsWith(query.toLowerCase()));
    if (!isValueCompletion) replaceStart = lineStart + indent.length;
    if (!force && items.some((item) => item.label.toLowerCase() === query.toLowerCase())) items = [];
  }
  if (!force && !items.length) return { items: [], replaceStart, replaceEnd };
  return { items: items.slice(0, 10), replaceStart, replaceEnd };
}


// Parsing lives in a pure module so it can be unit-tested; it never throws and
// reports actionable, line-numbered errors through `parseError`.
const normalizeManifest = normalizeKubernetesManifest;

function parseStudioYaml(yamlText, locateServiceSelector = false) {
  return parseKubernetesManifests(yamlText, { locateServiceSelector });
}

const STARTER = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
  namespace: default
spec:
  replicas: 3
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      containers:
        - name: web
          image: nginx:1.27
---
apiVersion: v1
kind: Service
metadata:
  name: web
spec:
  selector:
    app: web
  ports:
    - port: 80
      targetPort: 8080`;

export default function KubernetesStudio({ onClose, onCreateDiagram, onCompare, onApplyResourceYaml, onSwitch, diagramTabs = [], blankStart = false }) {
  const [comparing, setComparing] = useState(null); // what draws the comparison, once there is one
  const [previewTab, setPreviewTab] = useState("resources");
  const manifestPreviewTab = useRef("resources");
  const isKubeLab = previewTab === "kube-lab";
  const [lessonId, setLessonId] = useState(kubeLabLessons[0].id);
  const lesson = kubeLabLessons.find(({ id }) => id === lessonId);
  const [labDrafts, setLabDrafts] = useState(readKubeLabDrafts);
  const labDraft = labDrafts[lessonId] ?? lesson.starter;
  const [labChecked, setLabChecked] = useState(false);
  const [labDiagramMessage, setLabDiagramMessage] = useState(null);
  const [creatingLabDiagram, setCreatingLabDiagram] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(KUBE_LAB_DRAFTS_KEY, JSON.stringify(labDrafts));
    } catch {
      // Practice remains available in the current session when storage is blocked.
    }
  }, [labDrafts]);
  const fileInputRef = useRef(null);
  const yamlEditorRef = useRef(null);
  const [completion, setCompletion] = useState({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
  const [completionPosition, setCompletionPosition] = useState({ top: 44, left: 24 });
  const [dismissedCompletionLine, setDismissedCompletionLine] = useState(null);

  const [manifestFontSize, setManifestFontSize] = useState(EDITOR_FONT_SIZE);
  const [yamlScrollTop, setYamlScrollTop] = useState(0);
  const [shown, setShown] = useState(null); // { line, yaml }: the resource picked on the left, until the YAML changes
  const [manifestSplit, setManifestSplit] = useState(50);
  const [labSplit, setLabSplit] = useState(59);
  const previewSplit = isKubeLab ? labSplit : manifestSplit;
  const setPreviewSplit = isKubeLab ? setLabSplit : setManifestSplit;
  const workspaceRef = useRef(null);
  const splitDragRef = useRef(false);
  useEffect(() => {
    const onMove = (event) => {
      if (!splitDragRef.current || !workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      const next = 100 - ((event.clientX - rect.left) / rect.width) * 100;
      setPreviewSplit(Math.max(28, Math.min(72, next)));
    };
    const onUp = () => { splitDragRef.current = false; document.body.classList.remove("k8s-studio-resizing"); };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => { window.removeEventListener("pointermove", onMove); window.removeEventListener("pointerup", onUp); document.body.classList.remove("k8s-studio-resizing"); };
  }, [setPreviewSplit]);
  const [yamlText, setYamlText] = useState(() => readStudioDraft("kubernetes") ?? STARTER);
  const activeYamlText = isKubeLab ? labDraft : yamlText;
  // The app's shared Escape handler runs first; a listener of our own came after the canvas's, which took the key.
  const escapeRef = useRef(null);
  useEffect(() => closeOnEscape(() => escapeRef.current?.()), []);
  const [savedYamlText, setSavedYamlText] = useState(STARTER);
  const [importedFileNames, setImportedFileNames] = useState([]);
  const hasUnsavedChanges = yamlText !== savedYamlText;
  useEffect(() => { if (yamlText !== STARTER || readStudioDraft("kubernetes") !== null) writeStudioDraft("kubernetes", yamlText); }, [yamlText]);
  const [notice, setNotice] = useState("");
  const [bundleSources, setBundleSources] = useState([]);
  const [selectedBundleSource, setSelectedBundleSource] = useState("");
  const [bundleFile, setBundleFile] = useState(null);
  const [bundleFiles, setBundleFiles] = useState([]);
  const [bundleValuesFiles, setBundleValuesFiles] = useState([]);
  const [selectedValuesFile, setSelectedValuesFile] = useState("");
  const [renderingBundle, setRenderingBundle] = useState(false);
  const [error, setError] = useState("");
  const [snapshotText, setSnapshotText] = useState("");
  const [snapshotSummary, setSnapshotSummary] = useState([]);
  const [snapshotError, setSnapshotError] = useState("");
  const inspectSnapshot = () => {
    try {
      const data = JSON.parse(snapshotText);
      const items = Array.isArray(data) ? data : data?.items;
      const summary = summarizeKubernetesSnapshot(items);
      setSnapshotSummary(summary);
      setSnapshotError("");
    } catch (cause) { setSnapshotSummary([]); setSnapshotError(cause?.message || "Invalid snapshot JSON"); }
  };

  const [inspectedResourceId, setInspectedResourceId] = useState("");
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorDraft, setInspectorDraft] = useState("");
  const [inspectorScrollTop, setInspectorScrollTop] = useState(0);
  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;
    const warnBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnBeforeUnload);
    return () => window.removeEventListener("beforeunload", warnBeforeUnload);
  }, [hasUnsavedChanges]);

  const resetEditorView = () => {
    setCompletion((current) => ({ ...current, items: [], selectedIndex: 0 }));
    setDismissedCompletionLine(null);
    setYamlScrollTop(0);
    const editor = yamlEditorRef.current;
    if (editor) {
      // Switching drafts remounts the editor to clear native undo history.
      editor.scrollTop = 0;
      editor.scrollLeft = 0;
    }
  };

  const selectPreviewTab = (tab) => {
    if (creatingLabDiagram || tab === previewTab) return;
    if (tab === "kube-lab" || isKubeLab) resetEditorView();
    if (tab !== "kube-lab") manifestPreviewTab.current = tab;
    setPreviewTab(tab);
  };

  const selectLesson = (id) => {
    if (id === lessonId) return;
    resetEditorView();
    setLabChecked(false);
    setLabDiagramMessage(null);
    setLessonId(id);
  };

  const updateEditorText = (nextText) => {
    if (isKubeLab) {
      setLabDrafts((drafts) => ({ ...drafts, [lessonId]: nextText }));
      setLabChecked(false);
      setLabDiagramMessage(null);
    } else {
      setYamlText(nextText);
      setError("");
      setNotice("");
    }
  };

  const resetLabDraft = () => {
    if (labDraft !== lesson.starter && !window.confirm("Reset this practice draft to the starting YAML?")) return;
    resetEditorView();
    updateEditorText(lesson.starter);
  };

  const requestClose = useCallback(() => {
    if (creatingLabDiagram) return;
    onClose?.(); // Nothing is lost: the YAML is still there when the studio is opened again.
  }, [creatingLabDiagram, onClose]);

  const updateCompletions = (text, caret, force = false) => {
    const editor = yamlEditorRef.current;
    if (editor) {
      const beforeCaret = text.slice(0, caret);
      const lineIndex = beforeCaret.split("\n").length - 1;
      const column = beforeCaret.length - beforeCaret.lastIndexOf("\n") - 1;
      const lineHeight = manifestFontSize * 1.65;
      const charWidth = manifestFontSize * CHARACTER_WIDTH;
      const shell = editor.parentElement;
      const shellWidth = shell?.clientWidth || editor.clientWidth;
      const popupWidth = Math.min(390, Math.max(220, shellWidth - 16));
      const desiredLeft = editorGutter(lineCount, manifestFontSize) + 17 + column * charWidth - editor.scrollLeft;
      setCompletionPosition({
        ...suggestionPlacement(16 + lineIndex * lineHeight - editor.scrollTop, 16 + (lineIndex + 1) * lineHeight - editor.scrollTop, shell?.clientHeight || editor.clientHeight),
        left: Math.max(8, Math.min(shellWidth - popupWidth - 8, desiredLeft))
      });
    }
    const lineStart = text.lastIndexOf("\n", Math.max(0, caret - 1)) + 1;
    if (force) setDismissedCompletionLine(null);
    else if (dismissedCompletionLine === lineStart) {
      setCompletion({ items: [], replaceStart: lineStart, replaceEnd: caret, selectedIndex: 0 });
      return;
    } else if (dismissedCompletionLine !== null) {
      setDismissedCompletionLine(null);
    }
    const next = buildCompletions(text, caret, force);
    setCompletion({ ...next, selectedIndex: 0 });
  };
  const applyCompletion = (item) => {
    const editor = yamlEditorRef.current;
    if (!editor || !item) return;
    const start = completion.replaceStart;
    const end = completion.replaceEnd;
    const nextText = activeYamlText.slice(0, start) + item.insert + activeYamlText.slice(end);
    const nextCaret = start + item.insert.length;
    setCompletion({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
    replaceEditorText(editor, () => updateEditorText(nextText), nextCaret);
  };
  const handleYamlKeyDown = (event) => {
    if (creatingLabDiagram) return;
    if ((event.ctrlKey || event.metaKey) && event.code === "Space") {
      event.preventDefault();
      updateCompletions(activeYamlText, event.currentTarget.selectionStart, true);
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
      const lineStart = activeYamlText.lastIndexOf("\n", Math.max(0, caret - 1)) + 1;
      setDismissedCompletionLine(lineStart);
      setCompletion({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
      return;
    }
    if (event.key === "Enter" && !completion.items.length) {
      const editor = event.currentTarget;
      const before = activeYamlText.slice(0, editor.selectionStart);
      const line = before.slice(before.lastIndexOf("\n") + 1);
      const indentation = (line.match(/^\s*/) || [""])[0];
      const extraIndent = line.trim().endsWith(":") ? "  " : "";
      event.preventDefault();
      const inserted = "\n" + indentation + extraIndent;
      const nextText = activeYamlText.slice(0, editor.selectionStart) + inserted + activeYamlText.slice(editor.selectionEnd);
      const nextCaret = editor.selectionStart + inserted.length;
      replaceEditorText(editor, () => updateEditorText(nextText), nextCaret);
      updateCompletions(nextText, nextCaret);
    }
  };
  const parsed = useMemo(() => parseStudioYaml(yamlText), [yamlText]);
  const labParsed = useMemo(() => isKubeLab ? parseStudioYaml(labDraft, lesson.id === "services") : null, [isKubeLab, labDraft, lesson.id]);
  const labResult = useMemo(() => labParsed && inspectKubeLabDraft(lesson.id, labParsed), [lesson.id, labParsed]);
  const labPassed = labChecked && labResult && !labResult.problem && labResult.failures.length === 0;
  const diagnostics = useMemo(() => normalizeStudioDiagnostics("kubernetes", parsed.issues), [parsed.issues]);
  const checks = useMemo(() => summarizeGroups(groupFindings(diagnostics)), [diagnostics]);
  const worst = useMemo(() => worstByResource(diagnostics), [diagnostics]);
  // Scrolling draws the editor again; a long manifest must not be coloured again each time.
  const highlightLine = isKubeLab ? (labResult?.highlightSelector ? labParsed.selectorLine : null) : shown?.yaml === yamlText ? shown.line : null;
  const highlighted = useMemo(() => highlightYaml(activeYamlText, highlightLine), [activeYamlText, highlightLine]);
  const lineCount = activeYamlText.split("\n").length;
  const lineNumbers = useMemo(() => Array.from({ length: lineCount }, (_, index) => <span key={index}>{index + 1}</span>), [lineCount]);

  const showResource = (resource) => {
    const editor = yamlEditorRef.current;
    if (!editor || resource?.line == null) return;
    const start = yamlText.replace(/^\uFEFF/, "").split("\n").slice(0, resource.line).reduce((sum, line) => sum + line.length + 1, 0);
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(start, start);
    editor.scrollTop = Math.max(0, (resource.line - 2) * manifestFontSize * 1.65);
    editor.scrollLeft = 0;
    editor.scrollIntoView({ block: "nearest" });
    setShown({ line: resource.line, yaml: yamlText });
  };

  const inspectedResource = parsed.resources.find((resource) => resource.id === inspectedResourceId) || null;
  const inspectResource = (resource) => {
    setInspectedResourceId(resource.id);
    setInspectorDraft(stringify(resource.manifest));
    setInspectorOpen(true);
    setError("");
  };
  const copyInspectedResource = async () => {
    if (!inspectedResource) return;
    try {
      await navigator.clipboard.writeText(inspectorDraft);
      setNotice("Copied " + inspectedResource.kind + "/" + inspectedResource.name + " YAML.");
      setError("");
    } catch {
      setError("Clipboard access was blocked. Select the YAML and copy it manually.");
    }
  };
  const applyInspectedResource = async () => {
    if (!inspectedResource) return;
    try {
      if (inspectedResource.listItemIndex != null) {
        throw new Error("This resource comes from a List (for example kubectl get -o yaml output). Edit it in the main YAML editor; the inspector can only rewrite standalone documents.");
      }
      const editedDocuments = parseAllDocuments(inspectorDraft, { prettyErrors: true, uniqueKeys: true });
      if (editedDocuments.length !== 1) throw new Error("Edit exactly one Kubernetes resource in this inspector.");
      const editedDocument = editedDocuments[0];
      if (editedDocument.errors.length) throw editedDocument.errors[0];
      const editedManifest = editedDocument.toJSON();
      const normalized = normalizeManifest(editedManifest, inspectedResource.documentIndex + 1);
      if (!normalized) throw new Error("The edited YAML must include kind and metadata.name.");
      if (normalized.kind !== inspectedResource.kind || normalized.documentIndex !== inspectedResource.documentIndex) {
        throw new Error("Changing the resource kind is not supported in the inspector. Edit its fields and try again.");
      }
      if (normalized.name !== inspectedResource.name || normalized.namespace !== inspectedResource.namespace) {
        const collision = parsed.resources.find((candidate) =>
          candidate.id !== inspectedResource.id &&
          candidate.kind === normalized.kind &&
          candidate.name === normalized.name &&
          candidate.namespace === normalized.namespace
        );
        if (collision) throw new Error("A " + normalized.kind + " named '" + normalized.name + "' already exists in namespace '" + normalized.namespace + "'. Choose a unique name before applying.");
      }
      const nextYaml = replaceManifestDocument(yamlText, inspectedResource.documentIndex, editedManifest);
      try {
        await onApplyResourceYaml?.({ ...normalized, id: inspectedResource.id }, inspectedResource);
      } catch (callbackError) {
        throw new Error("The editor could not apply this resource change. The original YAML remains unchanged. " + (callbackError?.message || ""));
      }
      setYamlText(nextYaml);
      setSavedYamlText(nextYaml);
      setInspectorOpen(false);
      setNotice("Applied changes to " + normalized.kind + "/" + normalized.name + ".");
      setError("");
      setCompletion({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
    } catch (cause) {
      setError(cause?.message || "The resource YAML could not be applied.");
    }
  };
  const exportYaml = () => {
    if (!yamlText.trim() || parsed.parseError) { setError(parsed.parseError || "Add valid YAML before exporting."); return; }
    const blockingIssues = parsed.issues.filter((issue) => issue.severity === "error");
    if (blockingIssues.length && !window.confirm("This manifest set has " + blockingIssues.length + " validation error(s). Export the YAML anyway without rewriting it?")) return;
    const blob = new Blob([yamlText], { type: "application/yaml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = importedFileNames.length === 1
      ? importedFileNames[0].replace(/\.ya?ml$/i, "") + "-export.yaml"
      : "kubernetes-manifests.yaml";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setSavedYamlText(yamlText);
    setError("");
    setNotice("Exported the original manifest text. Validation does not rewrite your YAML.");
  };

  const importFile = async (event) => {
    const selectedFiles = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selectedFiles.length) return;
    let files = selectedFiles;
    let zipImportedFiles = null;
    const originalZipFile = selectedFiles.length === 1 && /\.zip$/i.test(selectedFiles[0].name) ? selectedFiles[0] : null;
    try {
      if (selectedFiles.length === 1 && /\.zip$/i.test(selectedFiles[0].name)) {
        zipImportedFiles = await readZipTextFiles(selectedFiles[0]);
        files = zipImportedFiles.map((entry) => ({ name: entry.name, text: entry.text }));
      }
    } catch (cause) {
      setError(cause?.message || "The selected ZIP bundle could not be read.");
      setNotice("");
      return;
    }

    // Kustomize overlays and Helm charts are source projects, not Kubernetes
    // API manifests. Detect them before extension checks so they never get
    // mistaken for deployable resources or overwrite the current editor.
    const paths = files.map((file) => String(file.webkitRelativePath || file.name).replace(/\\/g, "/"));
    const kustomizeFiles = paths.filter((path) => /(^|\/)(?:kustomization\.ya?ml|Kustomization)$/i.test(path));
    const helmCharts = paths.filter((path) => /(^|\/)Chart\.yaml$/i.test(path));
    if (kustomizeFiles.length || helmCharts.length) {
      const sourceOptions = [
        ...kustomizeFiles.map((path) => ({ type: "kustomize", path, directory: path.slice(0, path.lastIndexOf("/")) || ".", label: "Kustomize · " + (path.slice(0, path.lastIndexOf("/")) || ".") })),
        ...helmCharts.map((path) => ({ type: "helm", path, directory: path.slice(0, path.lastIndexOf("/")) || ".", label: "Helm chart · " + (path.slice(0, path.lastIndexOf("/")) || ".") })),
      ].sort((a, b) => {
        const rank = (entry) => entry.type === "kustomize" && /overlays?\/(staging|production)/i.test(entry.directory) ? 0 : entry.type === "kustomize" && /overlays?\//i.test(entry.directory) ? 1 : entry.type === "helm" ? 2 : 3;
        return rank(a) - rank(b) || a.directory.localeCompare(b.directory);
      });
      setYamlText("");
      setSavedYamlText("");
      setImportedFileNames(paths);
      setBundleSources(sourceOptions);
      setSelectedBundleSource(sourceOptions[0]?.path || "");
      setBundleFile(originalZipFile || { name: "folder-import" });
      const bundleContents = zipImportedFiles || await Promise.all(files
        .map((file, index) => ({ file, index }))
        .filter(({ index }) => /\.(?:ya?ml|tpl|json|txt|properties|conf)$/i.test(paths[index]))
        .map(async ({ file, index }) => ({ name: paths[index], text: await file.text() })));
      setBundleFiles(bundleContents);
      const valuesFiles = paths.filter((path) => /(^|\/)values[^/]*\.ya?ml$/i.test(path)).sort((a, b) => {
        const rank = (value) => /production/i.test(value) ? 0 : /staging/i.test(value) ? 1 : /(^|\/)values\.ya?ml$/i.test(value) ? 2 : 3;
        return rank(a) - rank(b) || a.localeCompare(b);
      });
      setBundleValuesFiles(valuesFiles);
      setSelectedValuesFile(valuesFiles[0] || "");
      setError("");
      setNotice(originalZipFile ? "Bundle loaded. Select an environment and render it to populate the resource preview." : "Folder loaded. Select a source and render it directly in K8s Studio.");
      return;
    }
    const invalidFiles = files.filter((file) => !/\.ya?ml$/i.test(file.name));
    if (invalidFiles.length) {
      setError("Choose only .yaml or .yml files. Invalid: " + invalidFiles.map((file) => file.name).join(", "));
      return;
    }
    setBundleFile(null);
    setBundleFiles([]);
    setBundleValuesFiles([]);
    setSelectedValuesFile("");
    setBundleSources([]);
    try {
      const importedFiles = zipImportedFiles || await Promise.all(files.map(async (file) => ({
        name: file.name,
        text: await file.text(),
      })));
      const combinedText = importedFiles.map((file) => file.text.trim()).filter(Boolean).join("\n---\n") + "\n";
      if (!combinedText.trim()) throw new Error("The selected YAML files are empty.");
      const documents = parseAllDocuments(combinedText, { prettyErrors: true, uniqueKeys: true });
      const parseFailure = documents.find((document) => document.errors.length);
      if (parseFailure) throw parseFailure.errors[0];
      const normalized = documents.map((document, index) => document.toJSON() == null ? null : normalizeManifest(document.toJSON(), index + 1));
      const invalidDocuments = normalized.flatMap((resource, index) => resource ? [] : [index + 1]);
      if (invalidDocuments.length) throw new Error("Document(s) " + invalidDocuments.join(", ") + " must include kind and metadata.name.");
      const distinctNames = new Set();
      const collisions = [];
      for (const resource of normalized.filter(Boolean)) {
        const key = resource.namespace + "/" + resource.kind + "/" + resource.name;
        if (distinctNames.has(key)) collisions.push(key);
        distinctNames.add(key);
      }
      if (collisions.length) throw new Error("The imported files contain duplicate resources: " + [...new Set(collisions)].join(", "));
      setYamlText(combinedText);
      setSavedYamlText(combinedText);
      setImportedFileNames(importedFiles.map((file) => file.name));
      setNotice("Loaded " + importedFiles.length + " YAML file(s) and " + normalized.filter(Boolean).length + " resource(s).");
      setError("");
    } catch (cause) {
      setError(cause?.message || "The selected YAML file(s) could not be read.");
    }
  };

  const renderSelectedBundle = async () => {
    const source = bundleSources.find((entry) => entry.path === selectedBundleSource);
    if (!source) { setError("Choose a Kustomize source or Helm chart first."); return; }
    if (!bundleFiles.length) { setError("No bundle files are available. Import the ZIP or folder again."); return; }
    setRenderingBundle(true);
    setError("");
    setNotice("Rendering " + source.label + " in your browser…");
    try {
      const renderedYaml = source.type === "kustomize"
        ? renderKustomizeBundle(bundleFiles, source.path)
        : renderHelmBundle(bundleFiles, source.path, selectedValuesFile, "sketchizi");
      const documents = parseAllDocuments(renderedYaml, { prettyErrors: true, uniqueKeys: true });
      const parseFailure = documents.find((document) => document.errors.length);
      if (parseFailure) throw new Error("Rendered YAML could not be parsed: " + parseFailure.errors[0].message);
      const normalized = documents.map((document, index) => document.toJSON() == null ? null : normalizeManifest(document.toJSON(), index + 1));
      const invalidDocuments = normalized.flatMap((resource, index) => resource ? [] : [index + 1]);
      if (invalidDocuments.length) throw new Error("Rendered document(s) " + invalidDocuments.join(", ") + " do not include kind and metadata.name.");
      const resources = normalized.filter(Boolean);
      if (!resources.length) throw new Error("The selected source rendered no Kubernetes resources.");
      const nextYaml = renderedYaml.endsWith("\n") ? renderedYaml : renderedYaml + "\n";
      setYamlText(nextYaml);
      setSavedYamlText(nextYaml);
      setImportedFileNames([source.label + " (rendered)"]);
      setBundleSources([]);
      setSelectedBundleSource("");
      setBundleFile(null);
      setBundleFiles([]);
      setBundleValuesFiles([]);
      setSelectedValuesFile("");
      setNotice("Rendered " + resources.length + " Kubernetes resource(s) locally in your browser.");
    } catch (cause) {
      setError(cause?.message || "Could not render the selected source bundle.");
      setNotice("");
    } finally {
      setRenderingBundle(false);
    }
  };

  const createLabDiagram = async () => {
    if (!labPassed || creatingLabDiagram) return;
    setCreatingLabDiagram(true);
    setLabDiagramMessage(null);
    try {
      const resources = lessonId === "services"
        ? [...labParsed.resources, ...servicePracticePods.map((pod, index) => normalizeManifest(pod, index + 2))]
        : labParsed.resources;
      if (await onCreateDiagram?.(resources, { target: "tab", name: lesson.title, practice: true }) === false) {
        throw new Error("The canvas is unavailable. Try again when you can edit the drawing.");
      }
      if (hasUnsavedChanges) setLabDiagramMessage({ text: "Practice diagram opened in a new tab. Your manifest draft is available under Back to manifest." });
      else onClose?.();
    } catch (cause) {
      setLabDiagramMessage({ text: cause?.message || "Could not create the practice diagram.", error: true });
    } finally {
      setCreatingLabDiagram(false);
    }
  };

  const createDiagram = async (target) => {
    if (!parsed.resources.length) {
      setError(parsed.parseError || "Add at least one Kubernetes resource with kind and metadata.name.");
      return;
    }
    if (parsed.parseError) {
      setError(parsed.parseError);
      return;
    }
    // Findings are about running the manifest. They never stop you from drawing it.
    try {
      if (await onCreateDiagram?.(parsed.resources, { target, name: importedFileNames.length === 1 ? importedFileNames[0].split("/").pop().replace(/\.(ya?ml|zip)$/i, "") : "" }) === false) return;
      setError("");
      setSavedYamlText(yamlText);
      setNotice(`Made a diagram of ${parsed.resources.length} Kubernetes resource(s).`);
      onClose?.();
    } catch (cause) {
      setError(cause?.message || "Could not create the Kubernetes diagram.");
    }
  };

  const createComparison = async (comparison, target) => {
    if (await onCompare?.("kubernetes", comparison, { target }) === false) return false;
    onClose?.();
    return true;
  };

  // Escape closes the top-most thing: the suggestions, then an open resource, then the studio.
  escapeRef.current = () => {
    if (completion.items.length) {
      const caret = yamlEditorRef.current?.selectionStart ?? 0;
      setDismissedCompletionLine(activeYamlText.lastIndexOf("\n", Math.max(0, caret - 1)) + 1);
      setCompletion({ items: [], replaceStart: 0, replaceEnd: 0, selectedIndex: 0 });
    } else if (inspectorOpen) setInspectorOpen(false);
    else requestClose();
  };

  return (
    <div className="k8s-studio-overlay" role="presentation">
      <section className="k8s-studio" role="dialog" aria-modal="true" aria-labelledby="k8s-studio-title">
        <header className="k8s-studio-header k8s-studio-header-compact">
          <h1 id="k8s-studio-title" className="devops-sr-only">K8s Studio</h1>
          <img className="devops-mark" src="/sketchizi-icon.svg" alt="" />
          <StudioSwitch active="kubernetes" onSwitch={onSwitch} disabled={creatingLabDiagram} />
          <div className="k8s-studio-header-row">
          <div className="k8s-studio-actions" role="group" aria-label="Import Kubernetes manifests">
          <button type="button" className="k8s-studio-secondary" disabled={isKubeLab} onClick={() => fileInputRef.current?.click()}>Import YAML</button>
          <input ref={fileInputRef} type="file" accept=".yaml,.yml,application/yaml,text/yaml" multiple hidden onChange={importFile} />
          <button type="button" className="k8s-studio-secondary" disabled={isKubeLab} onClick={() => document.getElementById("k8s-studio-source-bundle")?.click()}>Import bundle</button>
          <input id="k8s-studio-source-bundle" type="file" accept=".zip,application/zip,application/x-zip-compressed" hidden onChange={importFile} aria-label="Choose a ZIP containing a Kustomize bundle or Helm chart" />
          <button type="button" className="k8s-studio-secondary" disabled={isKubeLab} onClick={() => document.getElementById("k8s-studio-source-folder")?.click()}>Import folder</button>
          <input id="k8s-studio-source-folder" type="file" webkitdirectory="" multiple hidden onChange={importFile} aria-label="Choose a Kustomize overlay or Helm chart directory" />
          {!isKubeLab && importedFileNames.length > 0 && <span className="k8s-studio-import-status" role="status">{importedFileNames.length} file(s) loaded</span>}
          </div>
          <div className="k8s-studio-header-end">
          {isKubeLab ? <button type="button" className="k8s-studio-secondary" onClick={resetLabDraft} disabled={creatingLabDiagram || labDraft === lesson.starter}>Reset draft</button>
            : <button type="button" className="k8s-studio-secondary" onClick={() => { if (hasUnsavedChanges && yamlText.trim() && !window.confirm("Clear the YAML in the editor?")) return; setYamlText(""); setSavedYamlText(""); setImportedFileNames([]); setBundleSources([]); setSelectedBundleSource(""); setBundleFile(null); setBundleFiles([]); setBundleValuesFiles([]); setSelectedValuesFile(""); setNotice(""); setError(""); }}>Clear</button>}
            {!isKubeLab && <button type="button" className="k8s-studio-secondary" onClick={exportYaml} disabled={!yamlText.trim() || Boolean(parsed.parseError)}>Export YAML</button>}
            {!isKubeLab && <DiagramActions prefix="k8s-studio" comparing={previewTab === "compare" ? comparing || {} : null} tabs={diagramTabs} blankStart={blankStart} disabled={!parsed.resources.length || Boolean(parsed.parseError)} onCreate={createDiagram} />}
          </div>
          </div>
          <button type="button" className="k8s-studio-close" onClick={requestClose} disabled={creatingLabDiagram} aria-label="Close K8s Studio">×</button>
        </header>

        {!isKubeLab && bundleSources.length > 0 && (
          <section className="k8s-studio-bundle-panel" aria-label="Bundle source selection">
            <label htmlFor="k8s-studio-bundle-source">Detected source</label>
            <select id="k8s-studio-bundle-source" value={selectedBundleSource} onChange={(event) => setSelectedBundleSource(event.target.value)}>
              {bundleSources.map((source) => <option key={source.path} value={source.path}>{source.label}</option>)}
            </select>
            <p>{(() => {
              const source = bundleSources.find((entry) => entry.path === selectedBundleSource);
              if (!source) return "Select a source to see its render command.";
              return source.type === "kustomize"
                ? "K8s Studio resolves selected Kustomize resources and common transforms locally in this browser."
                : "K8s Studio renders supported Helm template expressions locally. Charts using advanced Go-template functions may require a fuller renderer.";
            })()}</p>
            {(() => { const source = bundleSources.find((entry) => entry.path === selectedBundleSource); return source?.type === "helm" ? <div className="k8s-studio-values-row"><label htmlFor="k8s-studio-values-file">Values file</label><select id="k8s-studio-values-file" value={selectedValuesFile} onChange={(event) => setSelectedValuesFile(event.target.value)}><option value="">Chart defaults</option>{bundleValuesFiles.map((path) => <option key={path} value={path}>{path}</option>)}</select></div> : null; })()}
            <button type="button" className="k8s-studio-primary k8s-studio-render-button" onClick={renderSelectedBundle} disabled={renderingBundle || !bundleFile || !selectedBundleSource}>{renderingBundle ? "Rendering…" : "Render selected source"}</button>
            <p>{"Rendering runs locally in your browser. The current canvas is not changed until you open the result as a diagram."}</p>
          </section>
        )}

        <div className={`k8s-studio-workspace${isKubeLab ? " k8s-lab-workspace" : ""}`} ref={workspaceRef} style={{ "--k8s-editor-width": previewSplit + "%" }}>
          <section className="k8s-studio-editor">
            <div className="k8s-studio-section-title k8s-studio-manifest-title">
              <div><h2>Manifest YAML</h2>{isKubeLab && <small className="k8s-lab-draft-label">Practice draft</small>}</div>
              <div className="k8s-yaml-editor-controls" aria-label="Manifest font size controls">
                <button type="button" onClick={() => setManifestFontSize((size) => Math.max(10, size - 1))} disabled={manifestFontSize <= 10} aria-label="Decrease manifest font size" title="Decrease font size">A−</button>
                <output aria-live="polite" title="Manifest font size">{manifestFontSize}px</output>
                <button type="button" onClick={() => setManifestFontSize((size) => Math.min(20, size + 1))} disabled={manifestFontSize >= 20} aria-label="Increase manifest font size" title="Increase font size">A+</button>
                              </div>
            </div>
            <div key={isKubeLab ? lesson.id : "manifest"} className={activeYamlText ? "k8s-yaml-editor-shell has-content" : "k8s-yaml-editor-shell"} style={{ "--ds-gutter": `${editorGutter(lineCount, manifestFontSize)}px` }}>
              <div className="k8s-yaml-line-numbers" aria-hidden="true" style={{ fontSize: `${manifestFontSize}px`, lineHeight: 1.65 }}><div style={{ transform: "translateY(-" + yamlScrollTop + "px)" }}>{lineNumbers}</div></div>
              <pre className="k8s-yaml-highlight" aria-hidden="true" style={{ fontSize: `${manifestFontSize}px`, lineHeight: 1.65 }}>{highlighted}</pre>
              <textarea
                ref={yamlEditorRef}
                aria-label={isKubeLab ? "Kubernetes practice YAML" : "Kubernetes YAML manifest"}
                spellCheck="false"
                autoCapitalize="off"
                autoCorrect="off"
                value={activeYamlText}
                readOnly={creatingLabDiagram}
                style={{ fontSize: `${manifestFontSize}px`, lineHeight: 1.65 }}
                onChange={(event) => {
                  const value = event.target.value;
                  const caret = event.target.selectionStart;
                  updateEditorText(value);
                  updateCompletions(value, caret);
                }}
                onClick={(event) => updateCompletions(activeYamlText, event.currentTarget.selectionStart)}
                onKeyUp={(event) => {
                  // ArrowUp/ArrowDown navigate the visible suggestion list; do not
                  // recompute completions on keyup or the selection jumps back to item 1.
                  if (completion.items.length && ["ArrowUp", "ArrowDown"].includes(event.key)) return;
                  if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) updateCompletions(activeYamlText, event.currentTarget.selectionStart);
                }}
                onKeyDown={handleYamlKeyDown}
                onBlur={() => window.setTimeout(() => setCompletion((current) => ({ ...current, items: [] })), 120)}
                onScroll={(event) => {
                  setYamlScrollTop(event.currentTarget.scrollTop);
                  const highlight = event.currentTarget.parentElement?.querySelector(".k8s-yaml-highlight");
                  if (highlight) {
                    highlight.scrollTop = event.currentTarget.scrollTop;
                    highlight.scrollLeft = event.currentTarget.scrollLeft;
                  }
                }}
                placeholder="Paste Kubernetes YAML here…"
              />
              {completion.items.length > 0 && (
                <div className="k8s-yaml-completions" style={{ top: completionPosition.top, bottom: completionPosition.bottom, maxHeight: completionPosition.maxHeight, left: completionPosition.left }} role="listbox" aria-label="YAML completions">
                  <div className="k8s-yaml-completion-heading">Kubernetes suggestions <kbd>↑</kbd><kbd>↓</kbd><kbd>Enter</kbd></div>
                  {completion.items.map((item, index) => (
                    <button type="button" role="option" aria-selected={index === completion.selectedIndex} className={index === completion.selectedIndex ? "k8s-yaml-completion active" : "k8s-yaml-completion"} key={item.label} onMouseDown={(event) => event.preventDefault()} onClick={() => applyCompletion(item)}>
                      <code>{item.label}</code><span>{item.detail}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="k8s-yaml-editor-status"><span>{lineCount} lines</span><span className="devops-key-hint">Ctrl+Space suggestions</span></div>
          </section>
          <div className="k8s-studio-splitter" role="separator" aria-label="Resize manifest and resource preview" aria-orientation="vertical" aria-valuemin={28} aria-valuemax={72} aria-valuenow={Math.round(previewSplit)} tabIndex={0} onPointerDown={(event) => { splitDragRef.current = true; document.body.classList.add("k8s-studio-resizing"); }} onKeyDown={(event) => { if (event.key === "ArrowLeft") { event.preventDefault(); setPreviewSplit((value) => Math.max(28, value - 3)); } if (event.key === "ArrowRight") { event.preventDefault(); setPreviewSplit((value) => Math.min(72, value + 3)); } }} />
          <aside className="k8s-studio-preview">
            <StudioTabs label="Resource preview views" active={previewTab} disabled={creatingLabDiagram} onSelect={selectPreviewTab} tabs={[
              { id: "resources", label: "Resources", count: isKubeLab ? null : parsed.resources.length },
              { id: "validation", label: "Validation", count: isKubeLab ? null : checks.count, tone: checks.severity },
              { id: "compare", label: "Compare" },
              { id: "kube-lab", label: "Kube Lab", domId: "k8s-lab-tab" },
            ]} />
            {previewTab === "compare" && <StudioCompare id="kubernetes" text={yamlText} onText={setYamlText} compare={compareKubernetes} accept=".yaml,.yml,application/yaml,text/yaml" join={joinYamlFiles}
              onOpen={({ open }) => showResource(open)} onCreate={createComparison} onReady={setComparing} />}
            {isKubeLab && <KubeLabPanel lesson={lesson} result={labResult} checked={labChecked} diagramMessage={labDiagramMessage} busy={creatingLabDiagram} onLessonChange={selectLesson} onCheck={() => setLabChecked(true)} />}
            {!isKubeLab && parsed.parseError ? <div className="k8s-studio-error" role="alert"><strong>YAML parsing failed</strong><p>{parsed.parseError}</p></div> : null}
            {!isKubeLab && previewTab !== "compare" && !parsed.parseError && !parsed.resources.length ? <div className="k8s-studio-empty">Resources will appear here after valid YAML is provided.</div> : null}
            {previewTab === "validation" && !parsed.parseError && parsed.resources.length > 0 && <StudioFindings findings={diagnostics} fixFor={kubernetesFix}
              nameOf={(resource) => resource.slice(resource.indexOf("/") + 1)}
              onOpen={(name) => showResource(parsed.resources.find((resource) => resource.kind + "/" + resource.name === name))} />}
            {previewTab === "resources" && <ResourceList resources={parsed.resources} worst={worst} onShow={showResource} onEdit={inspectResource} />}
            {!isKubeLab && parsed.unsupported.length > 0 && <details className="k8s-studio-notes"><summary>Import notes ({parsed.unsupported.length})</summary><ul>{parsed.unsupported.map((item, index) => <li key={index}>{item}</li>)}</ul></details>}
          </aside>
        </div>

        {!isKubeLab && (error || parsed.parseError || notice) && <div className={error || parsed.parseError ? "k8s-studio-message error" : "k8s-studio-message"} role={error || parsed.parseError ? "alert" : "status"}>{error || parsed.parseError || notice}</div>}
        {!isKubeLab && <details className="k8s-studio-snapshot-panel">
          <summary aria-label="Inspect read-only Kubernetes snapshot"><span className="k8s-studio-snapshot-icon" aria-hidden="true">▦</span><span><strong>Cluster snapshot</strong><small>Optional · Inspect exported resource status locally</small></span><span className="k8s-studio-snapshot-chevron" aria-hidden="true">⌄</span></summary>
          <p>Paste an authorized Kubernetes resource list as JSON. Inspection is local and read-only; no cluster connection or deployment occurs. Do not include sensitive cluster data.</p>
          <textarea aria-label="Kubernetes snapshot JSON" rows={4} value={snapshotText} onChange={(event) => setSnapshotText(event.target.value)} placeholder={'{"items":[{"kind":"Pod","metadata":{"name":"api"},"status":{"phase":"Running"}}]}'}/>
          <div className="k8s-studio-snapshot-actions"><button type="button" className="k8s-studio-secondary" onClick={inspectSnapshot}>Inspect snapshot</button><small>JSON resource list · No changes applied</small></div>
          {snapshotError && <p role="alert">{snapshotError}</p>}
          {snapshotSummary.length > 0 && <ul>{snapshotSummary.map((resource, index) => <li key={resource.kind + resource.namespace + resource.name + index}>{resource.kind} / {resource.namespace} / {resource.name} · {resource.phase || resource.type || (resource.ready + "/" + resource.desired + " ready")}</li>)}</ul>}
        </details>}
        {isKubeLab ? <footer className="k8s-studio-footer k8s-lab-footer">
          <div>
            <button type="button" className="k8s-studio-secondary" onClick={() => selectPreviewTab(manifestPreviewTab.current)} disabled={creatingLabDiagram}>Back to manifest</button>
            <button type="button" className="k8s-studio-primary" disabled={!labPassed || creatingLabDiagram || (labDiagramMessage && !labDiagramMessage.error)} onClick={createLabDiagram}>{creatingLabDiagram ? "Opening…" : "Open in new tab"}</button>
          </div>
        </footer> : null}
      {inspectorOpen && inspectedResource && <div className="k8s-studio-inspector-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setInspectorOpen(false); }}><section className="k8s-studio-inspector" role="dialog" aria-modal="true" aria-labelledby="k8s-inspector-title"><header className="k8s-studio-inspector-header"><div className="k8s-studio-inspector-identity"><span className="k8s-studio-inspector-kind">K8s Resource</span><strong id="k8s-inspector-title">{inspectedResource.kind}<span>/</span>{inspectedResource.name}</strong><small>{inspectedResource.namespace} <span>·</span> {inspectedResource.apiVersion}</small></div><button type="button" className="k8s-studio-inspector-close" aria-label="Close resource editor" onClick={() => setInspectorOpen(false)}>×</button></header><div className="k8s-studio-inspector-body"><div className="k8s-studio-inspector-editor-label"><span>Manifest YAML</span><span>{inspectorDraft.split("\n").length} lines</span></div><div className="k8s-studio-inspector-code" style={{ "--ds-gutter": `${editorGutter(inspectorDraft.split("\n").length, manifestFontSize)}px` }}><div className="k8s-studio-inspector-line-numbers" aria-hidden="true" style={{ fontSize: `${manifestFontSize}px`, lineHeight: 1.65 }}><div style={{ transform: "translateY(-" + inspectorScrollTop + "px)" }}>{Array.from({ length: Math.max(1, inspectorDraft.split("\n").length) }, (_, index) => <span key={index}>{index + 1}</span>)}</div></div><textarea className="k8s-studio-inspector-editor" style={{ fontSize: `${manifestFontSize}px`, lineHeight: 1.65 }} aria-label={"Edit YAML for " + inspectedResource.kind + "/" + inspectedResource.name} spellCheck="false" value={inspectorDraft} onScroll={(event) => setInspectorScrollTop(event.currentTarget.scrollTop)} onChange={(event) => { setInspectorDraft(event.target.value); setError(""); }} /></div></div><footer className="k8s-studio-inspector-footer"><span className="k8s-studio-inspector-note">Edits apply to this manifest, not the live cluster.</span><div className="k8s-studio-inspector-actions"><button type="button" className="k8s-studio-secondary" onClick={copyInspectedResource}>Copy YAML</button><button type="button" className="k8s-studio-secondary" onClick={() => setInspectorOpen(false)}>Cancel</button><button type="button" className="k8s-studio-primary" onClick={applyInspectedResource}>Apply changes</button></div></footer></section></div>}
      </section>
    </div>
  );
}
