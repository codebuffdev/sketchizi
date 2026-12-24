// What kinds of Kubernetes resources are, and the one or two facts worth showing about each. Shared by the studio and the diagram.
import { kubernetesIcons } from "../../kubernetesArchitectureLibrary.js";
import { shortImage } from "../devops/diagramParts.js";
import { CLUSTER_SCOPED_KINDS, WORKLOAD_KINDS as WORKLOADS, describeKubernetesResource } from "./kubernetesManifestModel.js";

export { WORKLOADS };
export const CLUSTER_KINDS = new Set(CLUSTER_SCOPED_KINDS.filter((kind) => kind !== "Namespace"));

export const isClusterWide = (kind) => CLUSTER_SCOPED_KINDS.includes(kind);

const iconNamed = (kind) => kubernetesIcons.find((icon) => icon.name === kind);
/** The puzzle piece stands for kinds without an icon of their own, which are mostly custom ones. */
export const kubernetesIcon = (kind) => iconNamed(kind === "ReplicationController" ? "ReplicaSet" : kind) || iconNamed("CustomResourceDefinition");

/** How the studio's list is ordered. */
export const FAMILIES = Object.freeze([["workload", "Workloads"], ["network", "Networking"], ["config", "Config & storage"], ["access", "Access"], ["policy", "Limits & policies"], ["cluster", "Cluster"], ["other", "Other"]]);
export function familyOf(kind) {
  if (isClusterWide(kind)) return "cluster";
  if (kind === "NetworkPolicy") return "network";
  if (["HorizontalPodAutoscaler", "PodDisruptionBudget", "ResourceQuota", "LimitRange"].includes(kind)) return "policy";
  return { entry: "network", service: "network", storage: "config" }[toneOf(kind)] || toneOf(kind);
}

/** The colour family of a kind in the diagram. */
export function toneOf(kind) {
  if (["Ingress", "Gateway", "HTTPRoute", "IngressClass", "ServiceMonitor"].includes(kind)) return "entry";
  if (["Service", "Endpoints", "EndpointSlice"].includes(kind)) return "service";
  if (WORKLOADS.includes(kind)) return "workload";
  if (["ConfigMap", "Secret"].includes(kind)) return "config";
  if (["PersistentVolumeClaim", "PersistentVolume", "StorageClass"].includes(kind)) return "storage";
  if (["ServiceAccount", "Role", "RoleBinding", "ClusterRole", "ClusterRoleBinding"].includes(kind)) return "access";
  return "other";
}

const KIND_NAMES = { PersistentVolumeClaim: "Volume claim", PersistentVolume: "Volume", HorizontalPodAutoscaler: "Autoscaler", ReplicationController: "Replication controller", PodDisruptionBudget: "Disruption budget", CustomResourceDefinition: "Custom type" };
/** A kind as words: "Volume claim". */
export const spaced = (kind) => KIND_NAMES[kind] || String(kind).replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`);
export const plural = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const NAMED = { "@hourly": "Every hour", "@daily": "Every day", "@midnight": "Every day", "@weekly": "Every week", "@monthly": "Every month", "@yearly": "Every year", "@annually": "Every year" };
/** The usual schedules in words, "*\/5 * * * *" → "Every 5 minutes"; others as they are written. */
export function scheduleWords(schedule) {
  const text = String(schedule || "").trim();
  if (!text) return "";
  if (NAMED[text]) return NAMED[text];
  const [minute, hour, date, month, day, more] = text.split(/\s+/);
  const number = (value, max) => /^\d{1,2}$/.test(value || "") && Number(value) <= max;
  const at = number(minute, 59) && number(hour, 23) ? `at ${hour.padStart(2, "0")}:${minute.padStart(2, "0")}` : "";
  if (!more && month === "*" && day) {
    if (date === "*" && day === "*") {
      const step = /^(?:\*|\*\/(\d+))$/;
      if (hour === "*" && step.test(minute)) { const n = Number(minute.match(step)[1] || 1); if (n === 1) return "Every minute"; if (60 % n === 0) return `Every ${n} minutes`; }
      if (minute === "0" && step.test(hour)) { const n = Number(hour.match(step)[1] || 1); if (n === 1) return "Every hour"; if (24 % n === 0) return `Every ${n} hours`; }
      if (at) return `Every day ${at}`;
    }
    if (at && date === "*" && number(day, 7)) return `Every ${DAYS[day]} ${at}`;
    if (at && day === "*" && number(date, 31)) return `Monthly on day ${Number(date)} ${at}`;
  }
  return `Schedule ${text}`;
}

/** The one or two things worth knowing about a resource. Names of keys only, never their values. */
export function kubernetesFacts({ kind, manifest }) {
  const spec = manifest?.spec || {};
  const { images, ports, hosts } = describeKubernetesResource({ kind, manifest });
  const keys = Object.keys({ ...(manifest?.data || {}), ...(manifest?.stringData || {}), ...(manifest?.binaryData || {}) }).length;
  if (kind === "Service" && spec.type === "ExternalName") return ["External name", String(spec.externalName || "")];
  if (kind === "Service") return [spec.clusterIP === "None" ? "Headless" : spec.type || "ClusterIP", ports.map((port) => port.replace("/TCP", "").replace("→", " → ")).join(", ")];
  if (kind === "Ingress") return [hosts.join(", ") || "Any host", spec.tls?.length ? "HTTPS" : ""];
  if (kind === "CronJob") return [images.map(shortImage).join(", "), scheduleWords(spec.schedule)];
  if (kind === "DaemonSet") return [images.map(shortImage).join(", "), "One on every node"];
  if (kind === "Pod" || kind === "Job") return [images.map(shortImage).join(", "), ""];
  if (kind === "StatefulSet") {
    const sizes = (spec.volumeClaimTemplates || []).map((claim) => claim?.spec?.resources?.requests?.storage).filter(Boolean);
    return [images.map(shortImage).join(", "), `${plural(spec.replicas ?? 1, "replica")}${sizes.length ? `, ${sizes.join(" + ")} each` : ""}`];
  }
  if (WORKLOADS.includes(kind)) return [images.map(shortImage).join(", "), plural(spec.replicas ?? 1, "replica")];
  if (kind === "ConfigMap" || kind === "Secret") return [keys ? plural(keys, "key") : "", ""];
  if (kind === "PersistentVolumeClaim") return [spec.resources?.requests?.storage || "", ""];
  if (kind === "PersistentVolume") return [spec.capacity?.storage || "", ""];
  if (kind === "HorizontalPodAutoscaler") return [`${spec.minReplicas ?? 1}–${spec.maxReplicas ?? "?"} replicas`, ""];
  if (kind === "PodDisruptionBudget") return [spec.minAvailable != null ? `At least ${spec.minAvailable} up` : spec.maxUnavailable != null ? `At most ${spec.maxUnavailable} down` : "", ""];
  if (kind === "PriorityClass") return [manifest?.value != null ? `Value ${manifest.value}` : "", ""];
  if (kind === "Role" || kind === "ClusterRole") return [plural((manifest?.rules || []).length, "rule"), ""];
  if (kind === "RoleBinding" || kind === "ClusterRoleBinding") return [manifest?.roleRef?.name ? `Gives ${manifest.roleRef.name}` : "", ""];
  if (kind === "NetworkPolicy") return [(Array.isArray(spec.policyTypes) ? spec.policyTypes : ["Ingress"]).join(" + "), ""];
  if (kind === "ResourceQuota") return [plural(Object.keys(spec.hard || {}).length, "limit"), ""];
  if (kind === "StorageClass") return [String(manifest?.provisioner || "").split(".").slice(0, 1).join(""), ""];
  return ["", ""];
}
