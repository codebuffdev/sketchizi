// The steps that explain a cloud diagram: the networks, then each resource along the traffic, with what it passes on to.
import { count, listOf } from "../diagram-tour/tourWords.js";

const MOST_STEPS = 24;
/** Said the first time a kind comes up. */
const ABOUT = [
  [/^aws_route53|_dns_/, "DNS turns a name such as shop.example.com into an address."],
  [/cloudfront|_cdn_|frontdoor|backend_bucket/, "A CDN keeps copies of files close to the visitors."],
  [/_wafv2_web_acl$|security_policy$/, "A web firewall turns harmful requests away before they get further."],
  [/^aws_a?lb$|^aws_elb$|^azurerm_lb$|forwarding_rule$|application_gateway$/, "A load balancer spreads requests over all running copies."],
  [/api_gateway_rest_api|apigatewayv2_api|api_management|api_gateway_gateway/, "An API gateway takes the requests from outside and picks who answers them."],
  [/lambda_function|function_app|cloudfunctions/, "A function runs only when something calls it. There is no server to look after."],
  [/^aws_ecs_service$|cloud_run|container_app$/, "It keeps containers running and replaces one that stops."],
  [/autoscaling_group$|scale_set$|instance_group_manager$/, "It adds servers when the load grows and removes them again."],
  [/eks_cluster$|kubernetes_cluster$|container_cluster$/, "It is a Kubernetes cluster that the cloud looks after."],
  [/sqs_queue|tasks_queue/, "A queue holds messages until somebody has time for them, so a busy moment loses nothing."],
  [/sns_topic|pubsub_topic/, "A topic passes each message on to everyone who signed up for it."],
  [/event_rule|scheduler/, "It starts others at set times, or when something happens."],
  [/s3_bucket|storage_bucket|storage_account/, "A bucket holds files of any size."],
  [/dynamodb|cosmosdb|firestore/, "It is a database without fixed tables, and without a server to look after."],
  [/elasticache|redis/, "A cache keeps answers in memory, so that the database is asked less often."],
  [/kms_/, "It holds the key that others encrypt their data with."],
  [/secret/, "It keeps passwords out of the code."],
];
const PASSES = {
  dns: (names) => `It points to ${names}.`, edge: (names) => `What it does not have itself, it asks ${names} for.`, entry: (names) => `It passes requests on to ${names}.`,
  message: (names) => `It hands its messages to ${names}.`,
};

/** `[{ kicker, title, text, show: [card ids], links: [[from, to]], group }]`, the card a step is about first. `order` is the way cards are read. */
export function terraformTour(project, order) {
  const byId = new Map(project.cards.map((card) => [card.id, card]));
  if (!order.length) return [];
  const { links, networks } = project;
  // Two resources can have one name, and "default" or "main" says too little: then with its kind.
  const titles = order.map((id) => byId.get(id).title);
  const nameOf = (id) => { const { title, label } = byId.get(id); return /^(?:this|main|default|example|primary)$/i.test(title) || titles.filter((other) => other === title).length > 1 ? `the ${label} ${title}` : title; };
  const inFull = (id) => `the ${byId.get(id).label} ${byId.get(id).title}`;
  const sentence = (text) => text.replace(/^the /, "The "); // a name stays as it is written
  const told = new Set();
  const about = (kind) => { const found = ABOUT.findIndex(([pattern]) => pattern.test(kind)); if (found < 0 || told.has(found)) return ""; told.add(found); return ABOUT[found][1]; };
  const incomingWords = (incoming) => { const names = listOf(incoming.map((link) => nameOf(link.from))); return incoming.length > 1 ? sentence(`${names} use it.`) : sentence(`${names} uses it.`); };
  const steps = [{
    kicker: "Cloud", title: "The whole picture", show: [], links: [],
    text: `${count(order.length, "resource")}${networks.length ? ` and ${count(networks.length, "network")}` : ""}. ${links.length ? "Requests come in on the left and move right to the data. A dashed arrow means it is only allowed to use it." : "None of them refers to another one."}`,
  }];
  networks.forEach((network) => {
    const inside = order.filter((id) => byId.get(id).network === network.id);
    if (!inside.length || inside.length === order.length) return;
    steps.push({
      kicker: network.label, title: network.name, show: inside, group: inside.length > 1, links: links.filter((link) => inside.includes(link.from) && inside.includes(link.to)).map((link) => [link.from, link.to]),
      text: `This is a network of its own${network.facts.length ? `: ${network.facts.join(", ")}` : ""}. ${count(inside.length, "resource")} ${inside.length === 1 ? "stands" : "stand"} in it. The rest is run by the cloud outside of it.`,
    });
  });
  const linked = order.filter((id) => links.some((link) => link.from === id || link.to === id));
  const weight = (id) => links.filter((link) => link.from === id || link.to === id).length;
  const chosen = new Set([...linked].sort((a, b) => weight(b) - weight(a)).slice(0, MOST_STEPS));
  linked.filter((id) => chosen.has(id)).forEach((id) => {
    const card = byId.get(id);
    const out = links.filter((link) => link.from === id && link.kind === "traffic");
    const allowed = links.filter((link) => link.from === id && link.kind === "access");
    const incoming = links.filter((link) => link.to === id);
    const toRole = (test) => listOf(out.filter((link) => test(byId.get(link.to).role)).map((link) => nameOf(link.to)));
    const passes = [];
    if (/waf|security_policy$/.test(card.kind)) { if (out.length) passes.push(`It guards ${toRole(() => true)}.`); }
    else if (PASSES[card.role]) { if (out.length) passes.push(PASSES[card.role](toRole(() => true))); }
    else if (card.role === "data") {
      const [starts, others] = [toRole((role) => role === "compute"), toRole((role) => role !== "compute")];
      if (starts) passes.push(`A change in it starts ${starts}.`);
      if (others) passes.push(`It is connected to ${others}.`);
    } else {
      const [calls, data, messages] = [toRole((role) => !["data", "message"].includes(role)), toRole((role) => role === "data"), toRole((role) => role === "message")];
      if (calls) passes.push(`It uses ${calls}.`);
      if (data) passes.push(`It works with the data in ${data}.`);
      if (messages) passes.push(`It sends messages to ${messages}.`);
    }
    const shown = out.length + allowed.length ? [...out, ...allowed] : incoming;
    steps.push({
      kicker: card.label, title: card.title, show: [id, ...shown.map((link) => (link.from === id ? link.to : link.from))], links: shown.map((link) => [link.from, link.to]),
      text: [
        about(card.kind),
        ...passes,
        allowed.length && `It is allowed to use ${listOf(allowed.map((link) => inFull(link.to)))}.`,
        !out.length && !allowed.length && incoming.length && incomingWords(incoming),
        card.open.length && card.tier !== "private" ? `The internet can reach it on ${card.open.includes("all ports") ? "all ports" : `port ${listOf(card.open)}`}.` : card.tier === "private" ? "It stands in a private subnet, so it cannot be reached from the internet directly." : "",
      ].filter(Boolean).join(" "),
    });
  });
  const alone = order.filter((id) => !linked.includes(id));
  if (alone.length && linked.length) steps.push({ kicker: "Not connected", title: alone.length === 1 ? nameOf(alone[0]) : count(alone.length, "resource"), show: alone, group: alone.length > 1, links: [], text: `Nothing else in this project refers to ${listOf(alone.map(nameOf), 4)}.` });
  return steps;
}
