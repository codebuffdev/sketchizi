// The steps that explain a Compose diagram: each service from the way in to the databases, then the order they start in.
import { count, listOf } from "../diagram-tour/tourWords.js";
import { composeServiceType } from "./composeServiceType.js";

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const MOST_STEPS = 24;

/** The ports a service opens on your computer: "8080:80" → "8080". */
function openPorts(service) {
  return (Array.isArray(service.ports) ? service.ports : []).map((port) => {
    if (isRecord(port)) return port.published ? String(port.published) : "";
    const parts = String(port ?? "").split("/")[0].replace(/\$\{[^}]*?:?-([^}]*)\}/g, "$1").split(":");
    return parts.length > 1 ? parts[parts.length - 2] : "";
  }).filter((port) => /^\d[\d-]*$/.test(port));
}

/** `[{ kicker, title, text, show, links }]`; cards are "service:api" and "volume:data", the one a step is about first. */
export function composeTour(document, { levels, edges, volumes }) {
  const services = Object.fromEntries(Object.entries(document?.services || {}).map(([name, service]) => [name, isRecord(service) ? service : {}]));
  const names = levels.flat();
  if (!names.length) return [];
  const card = (name) => `service:${name}`;
  const steps = [{
    kicker: "Compose project", title: document.name || "The whole picture", show: [], links: [],
    text: `${count(names.length, "service")}${edges.length ? ". Each one stands left of the services it relies on, so read it from left to right." : ", and none of them waits for another."}`,
  }];
  const plain = (name) => !edges.some((edge) => edge.from === name || edge.to === name) && !openPorts(services[name]).length;
  (names.length > MOST_STEPS ? names.filter((name) => !plain(name)).slice(0, MOST_STEPS) : names).forEach((name) => {
    const service = services[name];
    const needs = edges.filter((edge) => edge.from === name).map((edge) => edge.to);
    const usedBy = edges.filter((edge) => edge.to === name).map((edge) => edge.from);
    const mounts = volumes.filter((volume) => volume.members.includes(name)).map((volume) => volume.name);
    const ports = openPorts(service);
    const conditionOf = (to) => (isRecord(service.depends_on) ? service.depends_on[to]?.condition : "");
    const healthy = needs.filter((to) => conditionOf(to) === "service_healthy");
    const finished = needs.filter((to) => conditionOf(to) === "service_completed_successfully");
    const started = needs.filter((to) => !healthy.includes(to) && !finished.includes(to));
    const waits = [started.length && `${listOf(started)} ${started.length > 1 ? "have" : "has"} started`, healthy.length && `${listOf(healthy)} ${healthy.length > 1 ? "are" : "is"} healthy`, finished.length && `${listOf(finished)} ${finished.length > 1 ? "have" : "has"} finished`].filter(Boolean);
    const context = typeof service.build === "string" ? service.build : service.build?.context;
    steps.push({
      kicker: composeServiceType(name, service) === "database" ? "Data service" : "Service", title: name,
      show: [card(name), ...needs.map(card), ...mounts.map((volume) => `volume:${volume}`)],
      links: [...needs.map((to) => [card(name), card(to)]), ...mounts.map((volume) => [card(name), `volume:${volume}`])],
      text: [
        service.image ? `Runs the image ${String(service.image).split("@")[0]}.` : context ? `Built from the code in ${context}.` : "",
        ports.length ? `Open on port ${listOf(ports)} of your computer.` : "",
        waits.length ? `Starts once ${waits.join(" and ")}.` : "",
        !needs.length && usedBy.length ? `${listOf(usedBy)} ${usedBy.length > 1 ? "rely" : "relies"} on it.` : "",
        mounts.length ? `Its files are kept in the volume ${listOf(mounts)}, so they are still there after the container is replaced.` : "",
        !needs.length && !usedBy.length && !ports.length && !mounts.length ? "It stands on its own." : "",
      ].filter(Boolean).join(" "),
    });
  });
  if (edges.length) {
    const order = [...levels].reverse().map((level) => listOf(level, 4));
    steps.push({ kicker: "Start-up", title: "The order they start in", show: names.map(card), group: true, links: edges.map((edge) => [card(edge.from), card(edge.to)]), text: `First ${order.join(", then ")}. Stopping goes the other way round.` });
  }
  return steps;
}
