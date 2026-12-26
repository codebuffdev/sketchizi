import { listPersonalTemplates } from "./personalTemplateStore.js";

// The templates that can be chosen. What each one draws is in templateDrawings.js, which is loaded when it is needed.
export const TEMPLATE_GROUPS = Object.freeze([["systems", "Cloud & systems"], ["diagrams", "Diagrams"], ["planning", "Planning"]]);

const row = (id, group, name, description, keywords) => Object.freeze({ id, group, name, description, keywords });
export const TEMPLATES = Object.freeze([
  row("aws-web-app", "systems", "AWS web app", "CDN, load balancer, app servers, database", "three tier 3-tier vpc network subnet ec2 rds cloudfront elasticache scalable"),
  row("serverless-api", "systems", "Serverless API", "API Gateway, Lambda, DynamoDB", "aws cognito eventbridge functions"),
  row("event-driven", "systems", "Event-driven orders", "Kafka between independent services", "microservices queue broker producer consumer events"),
  row("kubernetes", "systems", "Kubernetes app", "Ingress, services, pods, storage", "k8s cluster deployment statefulset container"),
  row("url-shortener", "systems", "URL shortener", "The classic system design question", "interview cache redirect scalable"),
  row("chat-app", "systems", "Chat app", "WebSockets, presence, push", "system design messages realtime"),
  row("video-upload", "systems", "Video upload", "Queue, workers, storage, CDN", "system design media processing encoding"),
  row("design-interview", "systems", "Design interview", "Questions, numbers, parts, trade-offs", "system design interview framework board requirements"),
  row("flowchart", "diagrams", "Flowchart", "Questions, branches and ends", "process flow decision steps"),
  row("sequence", "diagrams", "Sequence diagram", "Who calls whom, in order", "uml login calls messages"),
  row("database", "diagrams", "Database", "Tables, keys and links", "erd er entity relationship sql schema"),
  row("retrospective", "planning", "Retrospective", "Sticky notes in four columns", "retro sprint team agile feedback"),
  row("user-journey", "planning", "User journey", "Steps, feelings and ideas", "customer map persona experience ux"),
  row("roadmap", "planning", "Roadmap", "Teams, months and a milestone", "timeline plan quarter gantt"),
]);

/** Every template: the ones a person saved on this device first. */
export const listTemplates = () => [
  ...listPersonalTemplates().map(({ id, name, description, updatedAt }) => ({ id, group: "personal", name, description, keywords: "", updatedAt })),
  ...TEMPLATES,
];

/** `[{ id, label, templates }]` for a group ("all" for every one) and what was typed; every word has to occur. Groups without a match are left out. */
export function groupTemplates(templates, { group = "all", query = "" } = {}) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  return [["personal", "Your templates"], ...TEMPLATE_GROUPS].map(([id, label]) => ({
    id, label,
    templates: templates.filter((item) => item.group === id && (group === "all" || group === id)
      && words.every((word) => `${item.name} ${item.description} ${item.keywords} ${label}`.toLowerCase().includes(word))),
  })).filter((item) => item.templates.length);
}
