// The steps that explain a Kubernetes diagram: the ways in, then each workload with what reaches it and what it needs,
// then access, storage and limits. Read from the manifests on the cards, so it is right after one of them was edited.
import { count, listOf } from "../diagram-tour/tourWords.js";
import { shortImage } from "../devops/diagramParts.js";
import { kubernetesLinks } from "./kubernetesDiagramLinks.js";
import { WORKLOADS, scheduleWords } from "./kubernetesFacts.js";
import { describeKubernetesResource } from "./kubernetesManifestModel.js";

const MOST_WORKLOADS = 24;
/** Said the first time a kind comes up. */
const ABOUT = {
  Deployment: "A Deployment keeps equal copies of a Pod running and swaps them one by one on an update.",
  StatefulSet: "A StatefulSet gives each Pod a fixed name and its own storage, which databases need.",
  DaemonSet: "A DaemonSet runs one Pod on every node.",
  Job: "A Job runs until its work is done, then stops.",
  CronJob: "A CronJob starts a Job on a schedule.",
  Pod: "A Pod made by hand is not replaced when its node fails; a Deployment would do that.",
  Service: "A Service is one fixed address for Pods that come and go.",
  Ingress: "An Ingress is the way in from outside.",
};
const ACCESS = ["Role", "ClusterRole", "RoleBinding", "ClusterRoleBinding", "ServiceAccount"];
const STORAGE = ["PersistentVolumeClaim", "PersistentVolume", "StorageClass"];
/** "the Service api", "the Services api and web". */
const the = (kind, resources) => `the ${kind}${new Set(resources).size > 1 ? "s" : ""} ${listOf(resources.map((resource) => resource.name))}`;
const namesOf = (resources) => listOf(resources.map((resource) => resource.name));

/** `resources`: `[{ id, kind, name, namespace, manifest }]`. Returns `[{ kicker, title, text, show: [ids], links: [[from, to]] }]`. */
export function kubernetesTour(resources) {
  const cards = resources.filter((resource) => resource.kind !== "Namespace");
  if (!cards.length) return [];
  const links = kubernetesLinks(resources).filter((link) => !link.implied && link.from.kind !== "Namespace");
  const told = new Set();
  const about = (kind) => { if (told.has(kind) || !ABOUT[kind]) return ""; told.add(kind); return ABOUT[kind]; };
  const covered = new Set();
  const steps = [];
  const step = (kicker, title, sentences, mine, used = [], group = false) => {
    const show = [...new Set(mine.map((resource) => resource.id))];
    show.forEach((id) => covered.add(id));
    steps.push({ kicker, title, text: sentences.filter(Boolean).join(" "), show, group, links: used.map((link) => [link.from.id, link.to.id]) });
  };
  const from = (resource, label) => links.filter((link) => link.from === resource && (!label || link.label === label));
  const to = (resource, label) => links.filter((link) => link.to === resource && (!label || link.label === label));

  const namespaces = new Set(cards.map((resource) => resource.namespace || "default"));
  steps.push({
    kicker: "Kubernetes", title: "The whole picture", show: [], links: [],
    text: `${count(cards.length, "resource")} in ${count(namespaces.size, "namespace")}. ${links.some((link) => link.label === "routes to") ? "Traffic comes in on the left and moves right to the Pods. Further right stands what they need." : "Read it from left to right: what runs, then what it needs."}`,
  });

  const ingresses = cards.filter((resource) => resource.kind === "Ingress");
  ingresses.forEach((ingress) => {
    const routes = from(ingress, "routes to");
    const secrets = from(ingress, "uses");
    const { hosts } = describeKubernetesResource(ingress);
    step("Ingress", ingress.name, [
      about("Ingress"),
      `It takes requests for ${hosts.length ? listOf(hosts, 3) : "any address"}${routes.length ? ` and passes them to ${the("Service", routes.map((link) => link.to))}` : ""}.`,
      routes.length && about("Service"),
      secrets.length && `The certificate for HTTPS is in ${the("Secret", secrets.map((link) => link.to))}.`,
    ], [ingress, ...[...routes, ...secrets].map((link) => link.to)], [...routes, ...secrets]);
  });

  // Workloads in the order the traffic reaches them.
  const reached = [];
  const services = cards.filter((resource) => resource.kind === "Service");
  const visit = (service) => from(service, "routes to").forEach((link) => { if (!reached.includes(link.to)) reached.push(link.to); });
  ingresses.forEach((ingress) => from(ingress, "routes to").forEach((link) => visit(link.to)));
  services.forEach(visit);
  const workloads = [...reached, ...cards.filter((resource) => WORKLOADS.includes(resource.kind) && !reached.includes(resource))];

  // A Service in front of several workloads, or of none, gets a step of its own.
  services.forEach((service) => {
    const routes = from(service, "routes to");
    if (routes.length === 1) return;
    const external = service.manifest?.spec?.type === "ExternalName";
    if (!routes.length && !to(service).length) return;
    step("Service", service.name, [
      about("Service"),
      routes.length ? `This one shares its traffic between ${namesOf(routes.map((link) => link.to))}.`
        : external ? `This one stands for ${service.manifest.spec.externalName}, outside the cluster.` : "Nothing in these manifests answers behind this one: no Pod has the labels it looks for.",
    ], [service, ...routes.map((link) => link.to)], routes);
  });

  // Workloads of one kind that nothing is connected to have the same story: one step for all of them.
  const alone = (workload) => !links.some((link) => link.from === workload || link.to === workload);
  const twins = (workload) => workloads.filter((other) => other.kind === workload.kind && alone(other));
  workloads.filter((workload) => !alone(workload) || twins(workload).length < 2 || twins(workload)[0] === workload).slice(0, MOST_WORKLOADS).forEach((workload) => {
    if (alone(workload) && twins(workload).length > 1) {
      const all = twins(workload);
      step(workload.kind, `${all.length} on their own`, [about(workload.kind), `${listOf(all.map((other) => other.name), 6)} run without a Service in front of them.`], all, [], true);
      return;
    }
    const spec = workload.manifest?.spec || {};
    const images = listOf(describeKubernetesResource(workload).images.map(shortImage), 3);
    const via = to(workload, "routes to").filter((link) => from(link.from, "routes to").length === 1);
    const uses = from(workload, "uses");
    const mounts = from(workload, "mounts");
    const helpers = [...to(workload, "scales"), ...to(workload, "protects")];
    const scaler = to(workload, "scales")[0]?.from.manifest?.spec;
    const budget = to(workload, "protects")[0]?.from.manifest?.spec;
    const copies = ["Deployment", "StatefulSet", "ReplicaSet", "ReplicationController"].includes(workload.kind) ? spec.replicas ?? 1 : 0;
    const type = via[0]?.from.manifest?.spec?.type;
    step(workload.kind, workload.name, [
      about(workload.kind),
      images && (copies ? `This one runs ${copies === 1 ? "1 copy" : `${copies} copies`} of ${images}.` : `It runs ${images}.`),
      workload.kind === "CronJob" && spec.schedule && `${scheduleWords(spec.schedule)}.`,
      via.length && `Others reach it through ${the("Service", via.map((link) => link.from))}${["LoadBalancer", "NodePort"].includes(type) ? ", which is also open to the outside" : ""}.`,
      via.length && about("Service"),
      uses.length && `Its settings come from ${listOf(uses.map((link) => `the ${link.to.kind} ${link.to.name}`))}.`,
      mounts.length && `Its data is kept in ${namesOf(mounts.map((link) => link.to))}, so it is still there when a Pod is replaced.`,
      scaler && `The autoscaler keeps between ${scaler.minReplicas ?? 1} and ${scaler.maxReplicas ?? "?"} copies, depending on the load.`,
      budget && (budget.minAvailable != null || budget.maxUnavailable != null) && `During maintenance ${budget.minAvailable != null ? `at least ${budget.minAvailable} must stay up` : `at most ${budget.maxUnavailable} may be down`}.`,
    ], [workload, ...via.map((link) => link.from), ...[...uses, ...mounts].map((link) => link.to), ...helpers.map((link) => link.from)], [...via, ...uses, ...mounts, ...helpers]);
  });

  const group = (kicker, title, sentence, mine) => {
    if (!mine.length) return;
    const ids = new Set(mine);
    step(kicker, title, [sentence], mine, links.filter((link) => ids.has(link.from) && ids.has(link.to)), mine.length > 1);
  };
  const bindings = links.filter((link) => ["grants role", "binds identity"].includes(link.label));
  const access = cards.filter((resource) => ACCESS.includes(resource.kind) && (resource.kind !== "ServiceAccount" || bindings.some((link) => link.to === resource)));
  if (bindings.length) group("Access", "Who may do what", "A Role lists what is allowed inside the cluster. A binding gives those rights to a service account, which Pods then act as.", access);
  const claims = links.filter((link) => ["bound to", "provisioned by"].includes(link.label));
  if (claims.length) group("Storage", "Where the data lives", "A volume claim asks for disk space. The storage behind it is what really holds the data.", cards.filter((resource) => STORAGE.includes(resource.kind) && claims.some((link) => link.from === resource || link.to === resource)));
  const policies = links.filter((link) => link.label === "applies to");
  if (policies.length) step("Network", "Who may talk to whom", ["A network policy limits which Pods may connect to the ones it points to. Everything it does not allow is blocked."], policies.flatMap((link) => [link.from, link.to]), policies, true);
  const limits = cards.filter((resource) => ["ResourceQuota", "LimitRange"].includes(resource.kind));
  group("Limits", limits.length === 1 ? limits[0].name : "Limits for everyone", "These hold for the whole namespace: how much memory, processor time and how many resources it may use.", limits);
  const rest = cards.filter((resource) => !covered.has(resource.id) && !links.some((link) => link.from === resource || link.to === resource));
  group("Not connected", rest.length === 1 ? rest[0].name : count(rest.length, "resource"), `Nothing else in these manifests points to ${listOf(rest.map((resource) => resource.name), 4)}.`, rest);
  return steps;
}
