// The packs of the icon library: which icon belongs where, under which name, and in which order.
// Entries of the collections (Eraser, AWS, Kubernetes, ...) are never changed: ids and artwork stay what drawings,
// favourites and recents refer to. This module only decides what the panel lists and how it is called there.
// Pure (no DOM, no React).

import { normalizeSearchValue } from "../catalog/iconSearchIndex.js";
import { shapeRows } from "./shapeIcons.js";

/** The row of packs at the top of the panel. */
export const PACK_TABS = Object.freeze([
  { id: "all", label: "All" },
  { id: "basic", label: "Basic" },
  { id: "logos", label: "Logos" },
  { id: "aws", label: "AWS" },
  { id: "azure", label: "Azure" },
  { id: "gcp", label: "GCP" },
  { id: "kubernetes", label: "K8s" },
  { id: "more", label: "More" },
]);

/** The packs behind "More". */
export const MORE_PACKS = Object.freeze([
  { id: "system-design", label: "System Design" },
  { id: "uml", label: "UML" },
  { id: "mindmaps", label: "Mind maps" },
  { id: "networking", label: "Networking" },
  { id: "sketch", label: "Hand-drawn" },
  { id: "cisco", label: "Cisco" },
  { id: "oracle", label: "Oracle Cloud" },
  { id: "fabric", label: "Microsoft Fabric" },
  { id: "dynamics", label: "Dynamics 365" },
]);

const LABELS = new Map([...PACK_TABS, ...MORE_PACKS].map((pack) => [pack.id, pack.label]));
LABELS.set("saved", "Saved").set("recent", "Recent").set("kubernetes", "Kubernetes");
export const packLabel = (id) => LABELS.get(id) || id;
export const isMorePack = (id) => MORE_PACKS.some((pack) => pack.id === id);
/** Every pack that holds icons, in the order ties are broken when searching. */
export const PACK_IDS = Object.freeze([...PACK_TABS.map((p) => p.id).filter((id) => id !== "all" && id !== "more"), ...MORE_PACKS.map((p) => p.id)]);

const readable = (value) => String(value).replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/* ---- Basic (Lucide, and the shapes it does not have) ---- */
export const BASIC_STROKE = "#1e1e1e";
export function basicSvg(markup) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="none" stroke="${BASIC_STROKE}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${markup}</svg>`;
}
/** The shapes among the icons, the usual ones first. */
export const shapesOf = (icons) => icons.filter((icon) => icon.shape !== undefined).sort((a, b) => a.shape - b.shape);
export function basicIcons(rows) {
  const { own, order } = shapeRows(rows);
  const entry = (from) => ([name, markup, tags]) => ({
    id: `${from}-${name}`,
    name: readable(name),
    category: order.has(name) ? "Shapes" : "Basic",
    ...(order.has(name) ? { shape: order.get(name) } : {}),
    source: "basic",
    tags: tags ? tags.split("|") : [],
    dark: true,
    src: `data:image/svg+xml,${encodeURIComponent(basicSvg(markup))}`,
  });
  const icons = [...own.map(entry("shape")), ...rows.map(entry("lucide"))];
  return [...shapesOf(icons), ...icons.filter((icon) => icon.shape === undefined)];
}

/* ---- Logos (Devicon, Simple Icons) ---- */
export function logoIcons(rows) {
  return rows.map((row) => ({
    id: `logo-${row.file}`,
    name: row.name,
    category: "Logos",
    source: "logos",
    searchAliases: row.aliases || [],
    tags: row.tags || [],
    ...(row.dark ? { dark: true } : {}),
    ...(row.one ? { oneColor: true } : {}),
    src: `/icon-packs/logos/${row.file}.svg`,
  }));
}

/* ---- Eraser: the clouds, and the few basic icons and logos the free sets do not have ---- */
const set = (names) => new Set(names.split(" "));
const ERASER_BASIC = set("airplane ant ball chair client dice door dslam female fire firewall fridge function goggles graduate load-balancer male nas parking paw plugs robot square-root switch tree user-edit vr websocket wheelchair wifi-router wlc zebra");
const ERASER_LOGOS = set("adobe adp afterpay alexa alteryx amazon amp amplitude appian arc arcgis assemblyscript authy avalara bing boomi box-com braintree braintrust braze checkpoint chromatic chromecast cloudquery cloudstack codemagic cohere commvault confluent cribl dagster dbt docusign dynamics-365 echarts edge excel exchange fivetran formstack groq gusto ibm ibm-cloud ibm-watson informatica juniper karpenter klaviyo kylin launchdarkly libreoffice lumberyard maildotru marketo matillion mediapipe metaflow microsoft microsoft-copilot microsoft-entra microsoft-fabric mikrotik minecraft mobileye monday monte-carlo mulesoft naver netgear nextdns nexus nintendo office onedrive openai openshift opentext outlook personio phonepe pinecone plaid powerpoint progress qualtrics qualys radix rasa recoil revolut ripple rubrik rudderstack sage sailpoint sas scylla segment sendgrid sentinelone servicenow sharepoint similarweb solarwinds solid sqlmesh square-payments tableau talend teams tempo tenable tencent-qq tether traefik ultralytics umbraco veeam virustotal vtex weaviate word workday xai xbox yandex yolo zscaler");
const ERASER_COLOR_LOGOS = set("dynamics-365 microsoft-copilot microsoft-fabric");
// Files of the color packs that are (nearly) black.
const ERASER_DARK = set("azure-artifacts azure-bonsai azure-data-explorer azure-functions azure-pipelines cisco-5g cisco-bridge cisco-building cisco-cell-phone cisco-firewall cisco-home cisco-key cisco-laptop cisco-lock cisco-pc cisco-phone cisco-stealthwatch cisco-tablet cisco-tv cisco-user cisco-vts cisco-wifi power-fx");
const ERASER_PREFIXES = [["azure-", "azure"], ["cisco-", "cisco"], ["oci-", "oracle"], ["fabric-", "fabric"], ["d365-", "dynamics"], ["power-", "dynamics"]];
const ERASER_NAMES = { openai: "OpenAI", xai: "xAI", ibm: "IBM", "ibm-cloud": "IBM Cloud", dbt: "dbt", sas: "SAS", adp: "ADP", nas: "NAS", vr: "VR", wlc: "WLC", dslam: "DSLAM", websocket: "WebSocket", "box-com": "Box", mulesoft: "MuleSoft", servicenow: "ServiceNow", sharepoint: "SharePoint", onedrive: "OneDrive", powerpoint: "PowerPoint", sendgrid: "SendGrid", docusign: "DocuSign", openshift: "OpenShift", solarwinds: "SolarWinds", launchdarkly: "LaunchDarkly", rudderstack: "RudderStack", "square-payments": "Square", "tencent-qq": "Tencent QQ", "monte-carlo": "Monte Carlo", nextdns: "NextDNS", sqlmesh: "SQLMesh", virustotal: "VirusTotal", teams: "Microsoft Teams", office: "Microsoft Office", word: "Microsoft Word", excel: "Microsoft Excel", edge: "Microsoft Edge", exchange: "Microsoft Exchange" };
const UPPER = new Set("ai api vm sql dns vpn cdn iam waf nat ip ml os id db hpc hci sap tv pc gke gpu tpu ssl nsg vcn erp hr fx bi b2c acl qos sd wan lan ddos sso vdi hsm kms nfs san ui ux aks ad avs nas ldap ssd ssh ftp ips ids aci ise dna wlc dslam gce ekm nlp hdi sdk 5g kql cx".split(" "));
const WORDS = { devops: "DevOps", iot: "IoT", postgresql: "PostgreSQL", mysql: "MySQL", mariadb: "MariaDB", openai: "OpenAI", bigquery: "BigQuery", bigtable: "Bigtable", vertexai: "Vertex AI", pubsub: "Pub/Sub", automl: "AutoML", apis: "APIs", openshift: "OpenShift", powershell: "PowerShell", vmware: "VMware", tensorflow: "TensorFlow", netapp: "NetApp", sendgrid: "SendGrid", signalr: "SignalR", vmss: "VMSS", fruad: "Fraud", qna: "Q&A", cloudtest: "CloudTest", beyondcorp: "BeyondCorp", expressroute: "ExpressRoute", fastconnect: "FastConnect", onelake: "OneLake" };
const SMALL = new Set(["and", "for", "of", "to", "with", "on", "as", "at"]);
const cloudName = (rest) => rest.split(/-+/).filter(Boolean).map((word, i) => WORDS[word] || (UPPER.has(word) ? word.toUpperCase() : i && SMALL.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1))).join(" ");

/* ---- Google Cloud (Google's own icons) ---- */
const GCP_NAMES = { alloydb: "AlloyDB", "ai-hypercomputer": "AI Hypercomputer", "google-kubernetes-engine": "GKE", "virtual-private-cloud": "VPC", "identity-and-access-management": "IAM" };
const GCP_ALIASES = { "google-kubernetes-engine": ["google kubernetes engine"], "apigee-api-platform": ["apigee"], "security-operations": ["secops", "chronicle"], "compute-engine": ["gce", "vm", "virtual machine"], "cloud-storage": ["gcs", "bucket"], "virtual-private-cloud": ["virtual private cloud"], "identity-and-access-management": ["identity and access management"] };
export function gcpIcons(ids) {
  return ids.map((id) => {
    const product = id.slice("gcp-".length);
    return { id, name: GCP_NAMES[product] || cloudName(product), category: "Google Cloud", source: "gcp", searchAliases: GCP_ALIASES[product] || [], src: `/icon-packs/gcp/${id}.svg` };
  });
}

/** The pack an Eraser icon is listed in, or null when a better version of it is in another pack. */
export function eraserPack(name) {
  if (name === "power-off") return null; // a basic icon, not a Power Platform one
  if (name.startsWith("gcp-")) return null; // Google's own icons are stored in the app
  const prefix = ERASER_PREFIXES.find(([start]) => name.startsWith(start));
  if (prefix) return prefix[1];
  if (ERASER_BASIC.has(name)) return "basic";
  return ERASER_LOGOS.has(name) ? "logos" : null;
}
function eraserEntry(icon, pack) {
  const file = icon.iconName || icon.id;
  const prefix = ERASER_PREFIXES.find(([start]) => file.startsWith(start))?.[0] || "";
  const color = pack === "basic" ? false : pack === "logos" ? ERASER_COLOR_LOGOS.has(file) : !ERASER_DARK.has(file);
  const label = ERASER_NAMES[file] || (prefix ? cloudName(prefix === "power-" ? file : file.slice(prefix.length)) : readable(file));
  return { ...icon, name: label, ...(color ? {} : { dark: true }) };
}

/* ---- AWS: short names ---- */
const AWS_SHORT = [
  [/^(Amazon )?Simple Storage Service (?=S3\b)/, ""], [/Simple Storage Service/, "S3"], [/Simple Notification Service/, "SNS"], [/Simple Queue Service/, "SQS"], [/Simple Email Service/, "SES"],
  [/Elastic Container Registry/, "ECR"], [/Elastic Container Service/, "ECS"], [/Elastic Kubernetes Service/, "EKS"], [/Elastic Block Store/, "EBS"], [/Elastic File System (?=EFS\b)/, ""], [/Elastic File System/, "EFS"],
  [/Identity and Access Management|Identity Access Management/, "IAM"], [/^IAM IAM/, "IAM"], [/Key Management Service/, "KMS"], [/Virtual Private Cloud$/, "VPC"], [/Virtual private cloud VPC/, "VPC"], [/^VPC VPC/, "VPC"],
  [/Certificate Manager/, "ACM"], [/Command Line Interface/, "CLI"], [/Cloud Development Kit/, "CDK"], [/Database Migration Service/, "DMS"], [/Elastic Load Balancing (?=\w)/, ""], [/Elastic Load Balancing/, "Load Balancer"],
  [/Managed Streaming for Apache Kafka/, "MSK (Kafka)"], [/Managed Workflows for Apache Airflow/, "MWAA (Airflow)"], [/Managed Service for Apache Flink/, "Managed Flink"], [/Managed Service for Prometheus/, "Prometheus"], [/OpenSearch Service/, "OpenSearch"],
  [/^X Ray/, "X-Ray"], [/Site to Site VPN/, "Site-to-Site VPN"], [/^Thing /, ""],
];
export function awsShortName(name) {
  let short = name.replace(/( 48)? (Light|Dark)$/, "").replace(/^(AWS|Amazon) (?=\S)/, "");
  for (const [from, to] of AWS_SHORT) short = short.replace(from, to);
  // "Aurora Amazon Aurora Instance alternate" -> "Aurora Instance alternate"
  short = short.replace(/ (AWS|Amazon) /g, " ").replace(/^(\S+) \1\b/, "$1").replace(/^(\S+ \S+) \1\b/, "$1");
  if (short === "S3 Bucket") return "Bucket";
  if (["Account", "Cloud"].includes(short)) return `AWS ${short}`;
  return short.charAt(0).toUpperCase() + short.slice(1);
}
const AWS_ALIASES = { S3: ["object storage", "bucket"], EC2: ["virtual machine", "vm", "elastic compute cloud"], VPC: ["virtual private cloud"], RDS: ["relational database service"], IAM: ["identity"], "Load Balancer": ["elb", "alb", "nlb"], ACM: ["certificate", "ssl", "tls"], DynamoDB: ["nosql"], CloudFront: ["cdn"], "Route 53": ["dns"], ElastiCache: ["redis", "memcached"] };
export function awsPackIcons(icons, darkFiles = new Set()) {
  return icons
    // The "48 Dark" twins of the general icons have no files; the light ones follow the theme.
    .filter((icon) => !/ 48 Dark$| Dark$/.test(icon.name))
    .map((icon) => {
      const name = awsShortName(icon.name);
      return { ...icon, name, fullName: icon.name, searchAliases: [icon.name, ...(AWS_ALIASES[name] || [])], ...(darkFiles.has(icon.src) ? { dark: true } : {}) };
    });
}

/* ---- Order: the usual ones first ---- */
const POPULAR = {
  basic: "User|Database|Server|Cloud|Lock|Smartphone|Monitor|Globe|Mail|Bell|Folder|File Text|Key|Shield|Git Branch|Users|Laptop|Router|Wifi|Network|Hard Drive|Cpu|Container|Layers|Code|Terminal|Settings|Search|House|Building|Calendar|Clock|Chart Column|Chart Line|Chart Pie|Credit Card|Shopping Cart|Message Circle|Phone|Camera|Image|Video|Bot|Zap|Star|Heart|Map Pin|Link|Trash|Check|X|Circle Check|Triangle Alert|Info",
  logos: "React|Docker|Postgres|Redis|Kafka|GitHub|Python|TypeScript|MongoDB|Terraform|Slack|Figma|GraphQL|OpenAI|Claude|Node.js|Next.js|NGINX|Kubernetes|MySQL|JavaScript|Java|Go|Rust|C++|C#|PHP|Ruby|Vue|Angular|Svelte|Tailwind CSS|HTML5|CSS3|Spring|Django|FastAPI|Flask|Express|NestJS|Elasticsearch|RabbitMQ|SQLite|Cassandra|Supabase|Firebase|Stripe|Cloudflare|Vercel|Netlify|AWS|Azure|Google Cloud|Git|GitLab|Jenkins|GitHub Actions|Argo CD|Helm|Prometheus|Grafana|Datadog|Linux|Ubuntu|Notion|Jira|Google|Gemini|Hugging Face|LangChain|Ollama",
  aws: "Lambda|EC2|S3|RDS|DynamoDB|CloudFront|API Gateway|SQS|SNS|VPC|Load Balancer|ECS|EKS|Fargate|IAM|Route 53|CloudWatch|EventBridge|Step Functions|Aurora|ElastiCache|Kinesis|Cognito|Secrets Manager|KMS|WAF|ECR|EBS|EFS|Glue|Athena|Redshift|OpenSearch|SageMaker|Bedrock|CloudFormation|CloudTrail|Bucket|User|Users|Client|Public subnet|Private subnet|Region|AWS Cloud",
  azure: "Virtual Machine|App Services|Functions|Function Apps|Storage Accounts|SQL Database|Azure SQL|Cosmos DB|Kubernetes Services|Container Registries|Container Instances|Virtual Networks|Load Balancers|Application Gateways|Front Doors|API Management Services|Service Bus|Event Hubs|Event Grid Topics|Key Vaults|Active Directory|Monitor|Application Insights|Log Analytics Workspaces|Cache Redis|Logic Apps|Data Factories|Cognitive Services|Machine Learning|DevOps|Resource Groups|Subscriptions|Firewalls|CDN Profiles|DNS Zones|Blob Block",
  gcp: "Compute Engine|Cloud Storage|Cloud Run|Cloud Functions|GKE|BigQuery|Cloud SQL|Pub/Sub|Firestore|Cloud Spanner|Bigtable|Memorystore|Cloud Load Balancing|Cloud CDN|Cloud DNS|VPC|App Engine|Vertex AI|Dataflow|Dataproc|Cloud Build|Artifact Registry|Secret Manager|IAM|Cloud Logging|Cloud Monitoring|API|Cloud Armor",
  kubernetes: "Pod|Deployment|Service|Ingress|Namespace|Node|ConfigMap|Secret|StatefulSet|DaemonSet|Job|CronJob|PersistentVolume|PersistentVolumeClaim|ReplicaSet|HorizontalPodAutoscaler",
};
const RANKS = Object.fromEntries(Object.entries(POPULAR).map(([id, names]) => [id, new Map(names.split("|").map((name, i) => [normalizeSearchValue(name) || name, i]))]));
export function popularFirst(packId, icons) {
  const ranks = RANKS[packId];
  if (!ranks) return icons;
  const seen = new Set();
  const head = []; const tail = [];
  for (const icon of icons) {
    const key = normalizeSearchValue(icon.name) || icon.name;
    const rank = ranks.get(key);
    // Two icons can have the same name (service and resource): only the first one leads.
    if (rank === undefined || seen.has(key)) tail.push(icon);
    else { seen.add(key); head.push([rank, icon]); }
  }
  return [...head.sort((a, b) => a[0] - b[0]).map(([, icon]) => icon), ...tail];
}

/**
 * Every pack with its icons, ready for the panel.
 * @param {{ basic?: object[], logos?: object[], aws?: object[], gcp?: object[], kubernetes?: object[], eraser?: object[], uml?: object[], mindmaps?: object[], networking?: object[], sketch?: object[], systemDesign?: object[], darkFiles?: string[] }} lists
 * @returns {Record<string, object[]>}
 */
export function buildPacks({ basic = [], logos = [], aws = [], gcp = [], kubernetes = [], eraser = [], uml = [], mindmaps = [], networking = [], sketch = [], systemDesign = [], darkFiles = [] } = {}) {
  const dark = new Set(darkFiles);
  const fromEraser = {};
  for (const icon of eraser) {
    const pack = eraserPack(icon.iconName || icon.id);
    if (pack) (fromEraser[pack] ||= []).push(eraserEntry(icon, pack));
  }
  const take = (id) => fromEraser[id] || [];
  const byName = (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });
  const packs = {
    basic: [...basic, ...take("basic")],
    logos: [...logos, ...take("logos")].sort(byName),
    aws: awsPackIcons(aws, dark),
    azure: take("azure"),
    gcp: [...gcp].sort(byName),
    kubernetes: kubernetes.map((icon) => (dark.has(icon.src) ? { ...icon, dark: true } : icon)),
    "system-design": systemDesign,
    uml, mindmaps, networking, sketch: sketch.map((icon) => ({ ...icon, dark: true })),
    cisco: take("cisco"), oracle: take("oracle"), fabric: take("fabric"), dynamics: take("dynamics"),
  };
  for (const id of Object.keys(POPULAR)) packs[id] = popularFirst(id, packs[id]);
  return packs;
}
