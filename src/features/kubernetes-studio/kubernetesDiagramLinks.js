// Which Kubernetes resources a diagram connects, and keeping the arrows right when one resource is edited. No DOM.
import { getIngressBackendServiceNames, getIngressTlsSecretNames } from "./kubernetesManifestModel.js";

const labelsMatch = (selector, labels) => selector && labels && Object.entries(selector).length > 0
  && Object.entries(selector).every(([key, value]) => labels[key] === value);

/** The arrows between resources (`{ id, kind, name, namespace, manifest }`): `{ from, to, label, color }`, each once. */
export function kubernetesLinks(resources) {
  const links = [];
  const seen = new Set();
  const add = (from, to, label, color = "#22a6b9") => {
    if (!from || !to || from.id === to.id) return;
    const key = `${from.id}->${to.id}:${label}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ from, to, label, color });
  };
  const workloads = resources.filter((resource) => ["Deployment", "StatefulSet", "DaemonSet", "ReplicaSet", "Pod", "Job", "CronJob"].includes(resource.kind));
  const services = resources.filter((resource) => resource.kind === "Service");
  const ingressResources = resources.filter((resource) => resource.kind === "Ingress");
  services.forEach((service) => {
    const selector = service.manifest?.spec?.selector;
    if (selector && Object.keys(selector).length) {
      workloads.forEach((workload) => {
        const labels = workload.kind === "Pod"
          ? workload.manifest?.metadata?.labels
          : workload.manifest?.spec?.template?.metadata?.labels || workload.manifest?.spec?.selector?.matchLabels;
        // A Service only selects pods in its own namespace.
        if (workload.namespace === service.namespace && labelsMatch(selector, labels)) add(service, workload, "routes to");
      });
    }
  });
  ingressResources.forEach((ingress) => {
    // Supports networking.k8s.io/v1 backends (backend.service.name) and legacy serviceName,
    // tolerating null rules/paths instead of crashing.
    getIngressBackendServiceNames(ingress.manifest).forEach((name) => add(ingress, services.find((service) => service.name === name && service.namespace === ingress.namespace), "routes to", "#9b78ef"));
    getIngressTlsSecretNames(ingress.manifest).forEach((secretName) => add(ingress, resources.find((resource) => resource.kind === "Secret" && resource.name === secretName && resource.namespace === ingress.namespace), "uses", "#9b78ef"));
  });
  resources.filter((resource) => resource.kind === "Namespace").forEach((namespace) => {
    // Namespace membership applies to every namespaced object, not just the
    // common networking and workload kinds. Omitted metadata.namespace means
    // the default namespace; cluster-scoped resources are deliberately excluded.
    const clusterScopedKinds = new Set([
      "Namespace", "Node", "PersistentVolume", "StorageClass", "ClusterRole",
      "ClusterRoleBinding", "CustomResourceDefinition",
    ]);
    resources.filter((resource) => resource.id !== namespace.id
      && !clusterScopedKinds.has(resource.kind)
      && (resource.manifest?.metadata?.namespace || "default") === namespace.name)
      .forEach((resource) => add(namespace, resource, "contains", "#6e91c9"));
  });
  resources.filter((resource) => resource.kind === "NetworkPolicy").forEach((policy) => {
    const selector = policy.manifest?.spec?.podSelector?.matchLabels || {};
    workloads.filter((workload) => workload.namespace === policy.namespace).forEach((workload) => {
      const labels = workload.kind === "Pod" ? workload.manifest?.metadata?.labels
        : workload.manifest?.spec?.template?.metadata?.labels || workload.manifest?.spec?.selector?.matchLabels;
      if (Object.keys(selector).length === 0 || labelsMatch(selector, labels)) add(policy, workload, "applies to", "#b68bea");
    });
  });
  resources.filter((resource) => resource.kind === "ServiceMonitor").forEach((monitor) => {
    const selector = monitor.manifest?.spec?.selector?.matchLabels || {};
    services.filter((service) => service.namespace === monitor.namespace).forEach((service) => {
      const labels = service.manifest?.metadata?.labels || {};
      if (Object.keys(selector).length === 0 || labelsMatch(selector, labels)) add(monitor, service, "monitors", "#b68bea");
    });
  });
  resources.filter((resource) => resource.kind === "PersistentVolumeClaim").forEach((claim) => {
    const volume = resources.find((resource) => resource.kind === "PersistentVolume"
      && resource.manifest?.spec?.claimRef?.name === claim.name
      && (!resource.manifest?.spec?.claimRef?.namespace || resource.manifest.spec.claimRef.namespace === claim.namespace));
    if (volume) add(claim, volume, "bound to", "#c59b4d");
    const storageClassName = claim.manifest?.spec?.storageClassName;
    if (storageClassName) {
      const storageClass = resources.find((resource) => resource.kind === "StorageClass" && resource.name === storageClassName);
      if (storageClass) add(claim, storageClass, "provisioned by", "#c59b4d");
    }
  });
  resources.filter((resource) => resource.kind === "StatefulSet").forEach((statefulSet) => {
    const serviceName = statefulSet.manifest?.spec?.serviceName;
    if (!serviceName) return;
    const service = services.find((candidate) => candidate.name === serviceName && candidate.namespace === statefulSet.namespace);
    if (service) add(statefulSet, service, "governed by", "#22a6b9");
  });
  resources.filter((resource) => resource.kind === "Pod" && resource.manifest?.spec?.nodeName).forEach((pod) => {
    const node = resources.find((candidate) => candidate.kind === "Node" && candidate.name === pod.manifest.spec.nodeName);
    if (node) add(pod, node, "runs on", "#6e91c9");
  });
  workloads.forEach((workload) => {
    const podSpec = workload.kind === "CronJob"
      ? workload.manifest?.spec?.jobTemplate?.spec?.template?.spec || {}
      : workload.manifest?.spec?.template?.spec || workload.manifest?.spec || {};
    const podTemplateLabels = workload.manifest?.spec?.template?.metadata?.labels || workload.manifest?.metadata?.labels || {};
    const referencedResources = new Map();
    const remember = (kind, name) => { if (name) referencedResources.set(kind + "/" + name, { kind, name }); };
    (podSpec.volumes || []).forEach((volume) => {
      remember("PersistentVolumeClaim", volume.persistentVolumeClaim?.claimName);
      remember("ConfigMap", volume.configMap?.name);
      remember("Secret", volume.secret?.secretName);
      (volume.projected?.sources || []).forEach((source) => {
        remember("ConfigMap", source.configMap?.name);
        remember("Secret", source.secret?.name);
      });
    });
    [...(podSpec.initContainers || []), ...(podSpec.containers || []), ...(podSpec.ephemeralContainers || [])].forEach((container) => {
      (container.envFrom || []).forEach((item) => {
        remember("ConfigMap", item.configMapRef?.name);
        remember("Secret", item.secretRef?.name);
      });
      (container.env || []).forEach((item) => {
        remember("ConfigMap", item.valueFrom?.configMapKeyRef?.name);
        remember("Secret", item.valueFrom?.secretKeyRef?.name);
      });
    });
    resources.filter((resource) => referencedResources.has(resource.kind + "/" + resource.name)
      && resource.namespace === workload.namespace
      && ["ConfigMap", "Secret", "PersistentVolumeClaim"].includes(resource.kind))
      .forEach((resource) => add(workload, resource, resource.kind === "PersistentVolumeClaim" ? "mounts" : "uses", "#c59b4d"));
    if (podSpec.serviceAccountName) {
      const account = resources.find((resource) => resource.kind === "ServiceAccount" && resource.name === podSpec.serviceAccountName && resource.namespace === workload.namespace);
      if (account) add(workload, account, "uses identity", "#b68bea");
    }
    const hpa = resources.find((resource) => resource.kind === "HorizontalPodAutoscaler"
      && resource.namespace === workload.namespace
      && resource.manifest?.spec?.scaleTargetRef?.name === workload.name
      && (!resource.manifest.spec.scaleTargetRef.kind || resource.manifest.spec.scaleTargetRef.kind === workload.kind));
    if (hpa) add(hpa, workload, "scales", "#b68bea");
    const pdb = resources.find((resource) => resource.kind === "PodDisruptionBudget"
      && resource.namespace === workload.namespace
      && labelsMatch(resource.manifest?.spec?.selector?.matchLabels, podTemplateLabels));
    if (pdb) add(pdb, workload, "protects", "#b68bea");
    if (workload.kind === "CronJob") {
      const jobTemplate = workload.manifest?.spec?.jobTemplate?.spec?.template?.spec || {};
      const cronReferences = new Set([
        ...(jobTemplate.volumes || []).flatMap((volume) => [volume.configMap?.name, volume.secret?.secretName, volume.persistentVolumeClaim?.claimName].filter(Boolean)),
        ...(jobTemplate.containers || []).flatMap((container) => [
          ...(container.envFrom || []).flatMap((item) => [item.configMapRef?.name, item.secretRef?.name].filter(Boolean)),
        ]),
      ]);
      resources.filter((resource) => cronReferences.has(resource.name) && resource.namespace === workload.namespace
        && ["ConfigMap", "Secret", "PersistentVolumeClaim"].includes(resource.kind))
        .forEach((resource) => add(workload, resource, "uses", "#c59b4d"));
    }
  });
  resources.filter((resource) => ["RoleBinding", "ClusterRoleBinding"].includes(resource.kind)).forEach((binding) => {
    const roleRef = binding.manifest?.roleRef;
    if (roleRef?.name) {
      const targetKind = roleRef.kind;
      const target = resources.find((resource) => resource.kind === targetKind && resource.name === roleRef.name
        && (binding.kind === "ClusterRoleBinding" || targetKind === "ClusterRole" || resource.namespace === binding.namespace));
      if (target) add(binding, target, "grants role", "#b68bea");
    }
    (binding.manifest?.subjects || []).filter((subject) => subject.kind === "ServiceAccount").forEach((subject) => {
      const account = resources.find((resource) => resource.kind === "ServiceAccount" && resource.name === subject.name
        && resource.namespace === (subject.namespace || binding.namespace));
      if (account) add(binding, account, "binds identity", "#b68bea");
    });
  });
  return links;
}

const cardOf = (element) => (element.isDeleted ? null : element.customData?.kubernetesManifestResource || null);
const describeCard = (element) => {
  const card = cardOf(element);
  const manifest = card.manifest || {};
  return {
    id: card.properties?.manifestResourceId, kind: manifest.kind || card.resourceType, manifest, element,
    name: manifest.metadata?.name || card.properties?.name, namespace: card.properties?.namespace || manifest.metadata?.namespace || "default",
  };
};
const cardsOn = (elements) => elements.filter((element) => element.type === "rectangle" && cardOf(element)?.properties?.manifestResourceId).map(describeCard);

/** The id on the card of a resource: the card with the same kind, name and namespace, else the one with that id. "" when it has none. */
export function findKubernetesCardId(elements, id, resource = {}) {
  const cards = cardsOn(elements);
  const same = cards.find((card) => card.kind === resource.kind && card.name === resource.name && card.namespace === (resource.namespace || "default"));
  return (same || cards.find((card) => card.id === id))?.id || "";
}

const changed = (element, patch) => ({ ...element, ...patch, version: (element.version || 0) + 1, versionNonce: Math.floor(Math.random() * 2147483647), updated: Date.now() });

/**
 * Compares the arrows on the canvas with what the manifests on its cards say. Arrows that still hold are left alone, with
 * any changes made to them by hand; wrong and double ones are marked deleted, with their words. `missing` still has to be drawn.
 */
export function syncKubernetesArrows(elements) {
  const cards = new Map(cardsOn(elements).map((card) => [card.element.id, card]));
  const words = new Map();
  for (const element of elements) if (element.type === "text" && element.containerId && !element.isDeleted) words.set(element.containerId, element.text);
  const drawn = elements
    .filter((element) => element.type === "arrow" && !element.isDeleted && String(element.id).startsWith("k8s-link-")
      && cards.has(element.startBinding?.elementId) && cards.has(element.endBinding?.elementId))
    .map((element) => ({ id: element.id, from: element.startBinding.elementId, to: element.endBinding.elementId, label: words.get(element.id) }));
  const kept = new Set();
  const claim = (link, sameLabel) => {
    const arrow = drawn.find((item) => !kept.has(item.id) && item.from === link.from.element.id && item.to === link.to.element.id
      && (sameLabel ? item.label === link.label : item.label === undefined));
    if (arrow) kept.add(arrow.id);
    return Boolean(arrow);
  };
  const missing = kubernetesLinks([...cards.values()]).filter((link) => !claim(link, true)).filter((link) => !claim(link, false));
  const gone = new Set(drawn.filter((arrow) => !kept.has(arrow.id)).map((arrow) => arrow.id));
  const removed = gone.size;
  for (const element of elements) if (gone.has(element.containerId)) gone.add(element.id);
  return {
    missing,
    removed,
    elements: !removed ? elements : elements.map((element) => {
      if (gone.has(element.id)) return element.isDeleted ? element : changed(element, { isDeleted: true });
      if (!element.boundElements?.some((bound) => gone.has(bound.id))) return element;
      return changed(element, { boundElements: element.boundElements.filter((bound) => !gone.has(bound.id)) });
    }),
  };
}

/** An arrow from the edge of one card to the edge of the other, for convertToExcalidrawElements(…, { regenerateIds: false }). */
export function kubernetesArrowSkeleton({ from, to, label, color }) {
  const centre = ({ element }) => [element.x + element.width / 2, element.y + element.height / 2];
  const [sx, sy] = centre(from);
  const [tx, ty] = centre(to);
  const [dx, dy] = [tx - sx, ty - sy];
  const reach = ({ element }) => 1 / Math.max(Math.abs(dx) / Math.max(element.width / 2, 1), Math.abs(dy) / Math.max(element.height / 2, 1), 1);
  const start = [sx + dx * reach(from), sy + dy * reach(from)];
  const end = [tx - dx * reach(to), ty - dy * reach(to)];
  const [x, y] = [Math.min(start[0], end[0]), Math.min(start[1], end[1])];
  return {
    id: `k8s-link-${Math.random().toString(36).slice(2, 13)}`, type: "arrow", x, y,
    width: Math.abs(end[0] - start[0]), height: Math.abs(end[1] - start[1]),
    points: [[start[0] - x, start[1] - y], [end[0] - x, end[1] - y]],
    strokeColor: color, strokeWidth: 2, roughness: 0, endArrowhead: "triangle", label: { text: label, fontSize: 11 },
  };
}

/** Adds the new arrows, tied to their two cards, so that moving a card moves them along. `arrows` are in the order of `links`. */
export function attachKubernetesArrows(elements, created, links) {
  const arrows = created.filter((element) => element.type === "arrow");
  const ties = new Map();
  arrows.forEach((arrow, index) => {
    const { from, to } = links[index];
    arrow.startBinding = { elementId: from.element.id, focus: 0, gap: 0 };
    arrow.endBinding = { elementId: to.element.id, focus: 0, gap: 0 };
    for (const { element } of [from, to]) ties.set(element.id, [...(ties.get(element.id) || []), { id: arrow.id, type: "arrow" }]);
  });
  return [
    ...elements.map((element) => (ties.has(element.id) ? changed(element, { boundElements: [...(element.boundElements || []), ...ties.get(element.id)] }) : element)),
    ...created,
  ];
}
