// Curated catalog of System Design primitives: 35 palette entries (33 infrastructure components + 2 annotation tools)
// in 7 categories, plus a handful of hidden legacy kinds kept so older saved diagrams and blueprints keep loading.
// Pure data: no React, no Excalidraw, safe to import from node --test.

// Node accent tones. Each category owns one tone; none of them is purple-family (see guardrails.test.js).
export const ACCENTS = ["slate", "emerald", "amber", "sky", "teal", "orange", "rose"];
export const PROTOCOLS = ["HTTPS", "gRPC", "RESP", "SQL", "Kafka", "AMQP"];
export const HEALTH_OVERRIDES = ["healthy", "degraded", "down"];

export const CATEGORIES = [
  { id: "traffic", label: "TRAFFIC", tone: "sky" },
  { id: "compute", label: "COMPUTE", tone: "emerald" },
  { id: "data", label: "DATA", tone: "amber" },
  { id: "specialised", label: "SPECIALISED STORES", tone: "teal" },
  { id: "messaging", label: "MESSAGING", tone: "orange" },
  { id: "control", label: "CONTROL", tone: "rose" },
  { id: "annotate", label: "ANNOTATE", tone: "slate" },
];
export const CATEGORY_BY_ID = Object.freeze(Object.fromEntries(CATEGORIES.map((category) => [category.id, category])));

// `entry: true` marks nodes that originate traffic when the simulator runs.
// `cache: true` marks nodes that shield downstream traffic using cacheHitRate.
// `terminal: true` marks sinks that never forward traffic.
const p = (def) => Object.freeze({
  cacheHitRate: 0,
  entry: false,
  cache: false,
  terminal: false,
  baseLatencyMs: 8,
  ...def,
  shortLabel: def.shortLabel || def.label,
});

// Palette order == sidebar order == 1-9 keyboard shortcut order (first nine entries). Every entry's accent is its
// category tone, so the badge, the node icon and the inspector swatch all agree. `aliases` feed the palette search.
const T = (def) => p({ accent: "sky", ...def });
const C = (def) => p({ accent: "emerald", ...def });
const D = (def) => p({ accent: "amber", ...def });
const S = (def) => p({ accent: "teal", ...def });
const M = (def) => p({ accent: "orange", ...def });
const K = (def) => p({ accent: "rose", ...def });
const A = (def) => p({ accent: "slate", annotation: true, ...def });

export const PRIMITIVES = Object.freeze([
  // ---- TRAFFIC (4)
  T({ kind: "client", icon: "smartphone", shortLabel: "Client", label: "Client", category: "traffic", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 100000, port: 443, image: "n/a (browser/app)", subtitle: "Browser · iOS · Android", entry: true, baseLatencyMs: 2, aliases: ["web", "mobile", "browser", "user", "app", "frontend"] }),
  T({ kind: "load-balancer", icon: "balancer", shortLabel: "Balancer", label: "Load balancer", category: "traffic", defaultProtocol: "HTTPS", replicas: 2, capacityPerReplica: 20000, port: 80, image: "nginx:1.27-alpine", subtitle: "L7 balancing", baseLatencyMs: 3, aliases: ["lb", "balancer", "nginx", "haproxy", "alb", "elb", "reverse proxy"] }),
  T({ kind: "cdn", icon: "cloud", shortLabel: "CDN", label: "CDN", category: "traffic", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 100000, cacheHitRate: 0.85, port: 443, image: "cloudfront/edge-cache", subtitle: "Edge cache", entry: true, cache: true, baseLatencyMs: 12, aliases: ["cloudfront", "cloudflare", "akamai", "fastly", "edge cache", "static assets"] }),
  T({ kind: "edge-compute", icon: "edge-compute", shortLabel: "Edge", label: "Edge compute", category: "traffic", defaultProtocol: "HTTPS", replicas: 3, capacityPerReplica: 20000, port: 8787, image: "cloudflare/workerd:latest", subtitle: "Functions at the edge", baseLatencyMs: 5, aliases: ["cloudflare workers", "workers", "lambda@edge", "edge functions", "vercel edge", "wasm"] }),

  // ---- COMPUTE (5)
  C({ kind: "microservice", icon: "cpu", shortLabel: "Service", label: "Service", category: "compute", defaultProtocol: "gRPC", replicas: 3, capacityPerReplica: 6000, port: 8080, image: "ghcr.io/acme/service:latest", subtitle: "Business logic", baseLatencyMs: 25, aliases: ["microservice", "api", "backend", "server", "app server", "container"] }),
  C({ kind: "worker", icon: "cog", shortLabel: "Worker", label: "Worker", category: "compute", defaultProtocol: "Kafka", replicas: 2, capacityPerReplica: 600, port: 9090, image: "ghcr.io/acme/worker:latest", subtitle: "Async job consumer", baseLatencyMs: 60, aliases: ["consumer", "background job", "celery", "sidekiq", "async"] }),
  C({ kind: "queue", icon: "arrows-lr", shortLabel: "Queue", label: "Queue", category: "compute", defaultProtocol: "Kafka", replicas: 3, capacityPerReplica: 15000, port: 9092, image: "bitnami/kafka:3.7", subtitle: "Task queue · buffering", baseLatencyMs: 5, aliases: ["sqs", "rabbitmq", "job queue", "task queue", "fifo", "buffer"] }),
  C({ kind: "retry-queue", icon: "retry-queue", shortLabel: "Retry", label: "Retry queue", category: "compute", defaultProtocol: "AMQP", replicas: 2, capacityPerReplica: 8000, port: 5672, image: "rabbitmq:3.13-management", subtitle: "Backoff · redelivery", baseLatencyMs: 8, aliases: ["dead letter", "dlq", "dead letter queue", "backoff", "redelivery", "retries"] }),
  C({ kind: "transcoder", icon: "transcoder", shortLabel: "Transcoder", label: "Transcoder", category: "compute", defaultProtocol: "gRPC", replicas: 2, capacityPerReplica: 300, port: 8080, image: "jrottenberg/ffmpeg:6-alpine", subtitle: "FFmpeg · media jobs", baseLatencyMs: 400, aliases: ["ffmpeg", "video", "media", "encode", "mediaconvert", "encoder"] }),

  // ---- DATA (5)
  D({ kind: "sql", icon: "database", shortLabel: "Database", label: "Database", category: "data", defaultProtocol: "SQL", replicas: 2, capacityPerReplica: 4000, port: 5432, image: "postgres:16", subtitle: "Relational · primary + replica", terminal: true, baseLatencyMs: 20, aliases: ["postgres", "postgresql", "mysql", "sql", "rdbms", "db", "relational"] }),
  D({ kind: "redis", icon: "zap", shortLabel: "Cache", label: "Cache", category: "data", defaultProtocol: "RESP", replicas: 3, capacityPerReplica: 40000, cacheHitRate: 0.8, port: 6379, image: "redis:7-alpine", subtitle: "In-memory cache", cache: true, baseLatencyMs: 1, aliases: ["redis", "memcached", "in-memory", "memory", "aws cache"] }),
  D({ kind: "write-behind-cache", icon: "write-behind", shortLabel: "Write-behind", label: "Write-behind cache", category: "data", defaultProtocol: "RESP", replicas: 3, capacityPerReplica: 40000, cacheHitRate: 0.9, port: 6379, image: "redis:7-alpine", subtitle: "Async flush to store", cache: true, baseLatencyMs: 1, aliases: ["write back", "write-back", "write behind", "lazy write", "async flush", "buffered writes"] }),
  D({ kind: "read-replica", icon: "read-replica", shortLabel: "Replicas", label: "Read replicas", category: "data", defaultProtocol: "SQL", replicas: 1, capacityPerReplica: 6000, port: 5432, image: "postgres:16", subtitle: "Async read scaling", terminal: true, baseLatencyMs: 12, aliases: ["replica", "read replica", "follower", "secondary", "read scaling"] }),
  D({ kind: "sharded-store", icon: "shards", shortLabel: "Sharded", label: "Sharded store", category: "data", defaultProtocol: "SQL", replicas: 4, capacityPerReplica: 5000, port: 26257, image: "cockroachdb/cockroach:v24.1.0", subtitle: "Hash-partitioned data", terminal: true, baseLatencyMs: 15, aliases: ["shard", "shards", "partition", "partitioned", "vitess", "cockroach", "cassandra", "dynamodb", "horizontal scaling"] }),

  // ---- SPECIALISED STORES (6)
  S({ kind: "object-storage", icon: "archive", shortLabel: "Objects", label: "Object storage", category: "specialised", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 5500, port: 9000, image: "minio/minio:latest", subtitle: "Blobs · static assets", terminal: true, baseLatencyMs: 35, aliases: ["s3", "bucket", "blob", "gcs", "minio", "azure blob", "storage"] }),
  S({ kind: "search", icon: "search", shortLabel: "Search", label: "Search index", category: "specialised", defaultProtocol: "HTTPS", replicas: 3, capacityPerReplica: 2500, port: 9200, image: "opensearchproject/opensearch:2.14.0", subtitle: "Full-text search", terminal: true, baseLatencyMs: 22, aliases: ["elastic", "elasticsearch", "opensearch", "solr", "lucene", "full text", "full-text"] }),
  S({ kind: "timeseries-store", icon: "timeseries", shortLabel: "Time-series", label: "Time-series store", category: "specialised", defaultProtocol: "SQL", replicas: 2, capacityPerReplica: 12000, port: 5432, image: "timescale/timescaledb:latest-pg16", subtitle: "Metrics · telemetry", terminal: true, baseLatencyMs: 14, aliases: ["tsdb", "influx", "influxdb", "timescale", "timescaledb", "prometheus", "metrics", "telemetry"] }),
  S({ kind: "graph-database", icon: "graph", shortLabel: "Graph", label: "Graph database", category: "specialised", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 3000, port: 7687, image: "neo4j:5", subtitle: "Nodes · relationships", terminal: true, baseLatencyMs: 25, aliases: ["neo4j", "graph db", "neptune", "relationships", "social graph", "cypher"] }),
  S({ kind: "vector-database", icon: "vector", shortLabel: "Vector", label: "Vector database", category: "specialised", defaultProtocol: "HTTPS", replicas: 2, capacityPerReplica: 2500, port: 6333, image: "qdrant/qdrant:v1.9.0", subtitle: "Embeddings · ANN search", terminal: true, baseLatencyMs: 18, aliases: ["embeddings", "pinecone", "weaviate", "qdrant", "milvus", "pgvector", "rag", "ann", "similarity search"] }),
  S({ kind: "cold-storage", icon: "snowflake", shortLabel: "Cold", label: "Cold storage", category: "specialised", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 500, port: 9000, image: "minio/minio:latest", subtitle: "Archive · infrequent access", terminal: true, baseLatencyMs: 120, aliases: ["glacier", "archive", "deep archive", "tape", "backup", "infrequent access"] }),

  // ---- MESSAGING (5)
  M({ kind: "stream-broker", icon: "stream-broker", shortLabel: "Stream", label: "Stream broker", category: "messaging", defaultProtocol: "Kafka", replicas: 3, capacityPerReplica: 15000, port: 9092, image: "bitnami/kafka:3.7", subtitle: "Partitioned event log", baseLatencyMs: 5, aliases: ["kafka", "kinesis", "redpanda", "pulsar", "event streaming", "event log", "streaming"] }),
  M({ kind: "pubsub", icon: "pubsub", shortLabel: "Pub/Sub", label: "Pub/sub topic", category: "messaging", defaultProtocol: "Kafka", replicas: 3, capacityPerReplica: 25000, port: 4222, image: "nats:2.10-alpine", subtitle: "Fan-out topics", baseLatencyMs: 6, aliases: ["pub sub", "pub/sub", "publish subscribe", "sns", "topic", "topics", "nats", "event bus", "fan out"] }),
  M({ kind: "websocket-gateway", icon: "websocket", shortLabel: "WebSocket", label: "WebSocket gateway", category: "messaging", defaultProtocol: "HTTPS", replicas: 2, capacityPerReplica: 15000, port: 8080, image: "nginx:1.27-alpine", subtitle: "Stateful · Live push", baseLatencyMs: 9, aliases: ["ws", "websocket", "web socket", "websockets", "socket.io", "realtime", "live push"] }),
  M({ kind: "serverless", icon: "braces", shortLabel: "Lambda", label: "Lambda", category: "messaging", defaultProtocol: "HTTPS", replicas: 5, capacityPerReplica: 400, port: 8080, image: "public.ecr.aws/lambda/nodejs:20", subtitle: "Scale-to-zero function", baseLatencyMs: 45, aliases: ["function", "functions", "faas", "serverless", "cloud function", "azure function", "aws lambda"] }),
  M({ kind: "cron-job", icon: "clock", shortLabel: "Cron", label: "Cron job", category: "messaging", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 50, port: 9090, image: "ghcr.io/acme/cron:latest", subtitle: "Scheduled trigger", baseLatencyMs: 100, aliases: ["cron", "scheduler", "scheduled job", "crontab", "eventbridge", "batch", "timer"] }),

  // ---- CONTROL (8)
  K({ kind: "rate-limiter", icon: "rate-limiter", shortLabel: "Rate limit", label: "Rate limiter", category: "control", defaultProtocol: "gRPC", replicas: 2, capacityPerReplica: 50000, port: 8081, image: "envoyproxy/ratelimit:master", subtitle: "Token bucket · quotas", baseLatencyMs: 2, aliases: ["throttle", "throttling", "token bucket", "quota", "429", "leaky bucket"] }),
  K({ kind: "load-shedder", icon: "load-shedder", shortLabel: "Shedder", label: "Load shedder", category: "control", defaultProtocol: "HTTPS", replicas: 2, capacityPerReplica: 40000, port: 10000, image: "envoyproxy/envoy:v1.30-latest", subtitle: "Drop low-priority load", baseLatencyMs: 2, aliases: ["shed", "load shedding", "overload protection", "backpressure", "priority drop", "503"] }),
  K({ kind: "circuit-breaker", icon: "circuit-breaker", shortLabel: "Breaker", label: "Circuit breaker", category: "control", defaultProtocol: "HTTPS", replicas: 2, capacityPerReplica: 40000, port: 10000, image: "envoyproxy/envoy:v1.30-latest", subtitle: "Fail fast · half-open", baseLatencyMs: 1, aliases: ["hystrix", "resilience4j", "fail fast", "trip", "fault tolerance", "resilience"] }),
  K({ kind: "bulkhead", icon: "bulkhead", shortLabel: "Bulkhead", label: "Bulkhead", category: "control", defaultProtocol: "HTTPS", replicas: 2, capacityPerReplica: 30000, port: 10000, image: "envoyproxy/envoy:v1.30-latest", subtitle: "Isolated resource pools", baseLatencyMs: 1, aliases: ["isolation", "pool isolation", "compartment", "thread pool", "blast radius"] }),
  K({ kind: "autoscaler", icon: "autoscaler", shortLabel: "Autoscaler", label: "Autoscaler", category: "control", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 1000, port: 8443, image: "n/a (control plane)", subtitle: "HPA · scale on load", baseLatencyMs: 4, aliases: ["hpa", "keda", "scale out", "auto scaling", "autoscaling", "asg", "scaling group"] }),
  K({ kind: "region", icon: "region", shortLabel: "Region", label: "Region", category: "control", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 100000, port: 443, image: "n/a (infrastructure boundary)", subtitle: "Geo · availability zone", baseLatencyMs: 2, aliases: ["az", "availability zone", "multi region", "multi-region", "geo", "datacenter", "data center", "dc", "zone"] }),
  K({ kind: "api-gateway", icon: "gateway", shortLabel: "Gateway", label: "API gateway", category: "control", defaultProtocol: "HTTPS", replicas: 2, capacityPerReplica: 8000, port: 8080, image: "kong:3.6", subtitle: "Routing · rate limits", baseLatencyMs: 10, aliases: ["gateway", "api gw", "kong", "apigee", "ingress", "routing"] }),
  K({ kind: "sidecar-proxy", icon: "sidecar", shortLabel: "Sidecar", label: "Sidecar proxy", category: "control", defaultProtocol: "gRPC", replicas: 3, capacityPerReplica: 30000, port: 15001, image: "envoyproxy/envoy:v1.30-latest", subtitle: "Envoy · service mesh", baseLatencyMs: 1, aliases: ["envoy", "istio", "linkerd", "service mesh", "mesh", "proxy", "side car"] }),

  // ---- ANNOTATE (2): annotation tools, not infrastructure. They never enter the simulator or the Compose/K8s export.
  A({ kind: "note", icon: "note", accent: "amber", shortLabel: "Note", label: "Note", category: "annotate", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 1, port: 1, image: "n/a (annotation)", subtitle: "Sticky annotation", baseLatencyMs: 1, size: { width: 220, height: 132 }, minSize: { width: 120, height: 72 }, aliases: ["sticky", "sticky note", "comment", "annotation", "text", "label", "callout", "todo"] }),
  A({ kind: "section", icon: "section", shortLabel: "Section", label: "Section", category: "annotate", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 1, port: 1, image: "n/a (annotation)", subtitle: "Architectural grouping frame", baseLatencyMs: 1, size: { width: 560, height: 340 }, minSize: { width: 200, height: 140 }, aliases: ["group", "frame", "container", "boundary", "zone", "swimlane", "vpc", "subnet", "layer", "tier"] }),

  // ---- Hidden legacy kinds. Not in the palette, but diagrams, blueprints and templates saved by earlier builds use them,
  // so they must keep resolving (no "unknown element" fallbacks) and keep rendering / simulating exactly as before.
  T({ kind: "dns", icon: "globe", shortLabel: "DNS", label: "DNS / Route53", category: "traffic", defaultProtocol: "HTTPS", replicas: 2, capacityPerReplica: 100000, port: 53, image: "coredns/coredns:1.11.1", subtitle: "Name resolution", entry: true, baseLatencyMs: 4, hidden: true }),
  T({ kind: "external-api", icon: "external-api", shortLabel: "External API", label: "External 3rd-Party API", category: "traffic", accent: "amber", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 2000, port: 10000, image: "n/a (external managed API)", subtitle: "Stripe · LLM · Rate-limited", baseLatencyMs: 240, hidden: true }),
  C({ kind: "stream-processor", icon: "stream-processor", shortLabel: "Stream", label: "Stream Processor", category: "compute", defaultProtocol: "Kafka", replicas: 2, capacityPerReplica: 12000, port: 8081, image: "flink:1.19", subtitle: "Flink · Kafka Streams", baseLatencyMs: 22, hidden: true }),
  D({ kind: "nosql", icon: "database-nosql", shortLabel: "NoSQL", label: "NoSQL Store", category: "data", accent: "slate", defaultProtocol: "HTTPS", replicas: 3, capacityPerReplica: 4000, port: 27017, image: "mongo:7", subtitle: "Document store", terminal: true, baseLatencyMs: 18, hidden: true }),
  S({ kind: "warehouse", icon: "warehouse", shortLabel: "OLAP", label: "Data Warehouse (OLAP)", category: "specialised", accent: "amber", defaultProtocol: "SQL", replicas: 1, capacityPerReplica: 8000, port: 8123, image: "clickhouse/clickhouse-server:24.8", subtitle: "ClickHouse · BigQuery", terminal: true, baseLatencyMs: 45, hidden: true }),
  K({ kind: "auth", icon: "shield", shortLabel: "Auth", label: "Auth / IAM", category: "control", accent: "amber", defaultProtocol: "HTTPS", replicas: 2, capacityPerReplica: 3000, port: 8443, image: "quay.io/keycloak/keycloak:25.0", subtitle: "Identity · tokens", baseLatencyMs: 18, hidden: true }),
  K({ kind: "observability", icon: "activity", shortLabel: "Metrics", label: "Metrics & Logging", category: "control", accent: "slate", defaultProtocol: "HTTPS", replicas: 1, capacityPerReplica: 20000, port: 9090, image: "prom/prometheus:v2.53.0", subtitle: "Prometheus · Loki", terminal: true, baseLatencyMs: 6, hidden: true }),
]);

/** Kinds that draw on the canvas (Note, Section) but are not infrastructure: no traffic, no stack export, no auto-layout. */
export const ANNOTATION_KINDS = Object.freeze(new Set(PRIMITIVES.filter((item) => item.annotation).map((item) => item.kind)));
export const isAnnotationKind = (kind) => ANNOTATION_KINDS.has(kind);

/** Message brokers that buffer and deliver to consumers (the simulator models consumer lag for these). */
export const BROKER_KINDS = Object.freeze(new Set(["queue", "retry-queue", "stream-broker"]));

/** What the sidebar shows: every non-hidden primitive, in catalog order. */
export const PALETTE_PRIMITIVES = Object.freeze(PRIMITIVES.filter((item) => !item.hidden));
export const PALETTE_COUNT = PALETTE_PRIMITIVES.length;
export const INFRASTRUCTURE_COUNT = PALETTE_PRIMITIVES.filter((item) => !item.annotation).length;

// The catalog is role-based; the icon library groups every palette primitive by its architectural category.
// Kept as a stable six-item shortcut set for existing integrations.
export const QUICK_KINDS = Object.freeze(["client", "api-gateway", "microservice", "sql", "redis", "queue"]);

export const PRIMITIVES_BY_KIND = Object.freeze(Object.fromEntries(PRIMITIVES.map((item) => [item.kind, item])));

export function getPrimitive(kind) {
  return PRIMITIVES_BY_KIND[kind] || null;
}

export function primitivesByCategory() {
  return CATEGORIES.map((category) => ({
    ...category,
    items: PALETTE_PRIMITIVES.filter((item) => item.category === category.id),
  }));
}

export function quickPrimitives() {
  return QUICK_KINDS.map((kind) => PRIMITIVES_BY_KIND[kind]);
}

/** Category-grouped complement to the legacy six-item shortcut set. */
export function morePrimitivesByCategory() {
  const quick = new Set(QUICK_KINDS);
  return CATEGORIES
    .map((category) => ({ ...category, items: PALETTE_PRIMITIVES.filter((item) => item.category === category.id && !quick.has(item.kind)) }))
    .filter((category) => category.items.length > 0);
}

/** 1–9 keyboard shortcut -> primitive (first nine palette entries, in catalog order). */
export function getPrimitiveForShortcut(key) {
  const index = Number(key) - 1;
  return Number.isInteger(index) && index >= 0 && index < 9 ? PALETTE_PRIMITIVES[index] : null;
}

const normalize = (value) => String(value || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9@.]+/g, " ").trim();

/** Everything a palette search can match for one primitive, normalised. Image tags are deliberately excluded. */
export function primitiveSearchText(primitive) {
  const category = CATEGORY_BY_ID[primitive.category];
  return normalize([primitive.label, primitive.shortLabel, primitive.kind, primitive.subtitle, category?.label, ...(primitive.aliases || [])].join(" "));
}

/**
 * Live palette filter. Every whitespace-separated query token must be the start of a word in a primitive's label, short
 * label, kind, subtitle, category name or aliases ("kafka" -> Stream broker, "s3" -> Object storage, "redis" -> Cache,
 * "elastic" -> Search index). Catalog order is preserved inside a category, and categories with no match are dropped,
 * so the UI never renders an empty header. `total` is the number the sidebar counter shows.
 */
export function filterPalette(query = "") {
  const tokens = normalize(query).split(" ").filter(Boolean);
  const matches = (primitive) => {
    if (!tokens.length) return true;
    const words = primitiveSearchText(primitive).split(" ");
    return tokens.every((token) => words.some((word) => word.startsWith(token)));
  };
  const groups = primitivesByCategory()
    .map((category) => ({ ...category, items: category.items.filter(matches) }))
    .filter((category) => category.items.length > 0);
  return { total: groups.reduce((sum, group) => sum + group.items.length, 0), groups };
}

/** Fresh, serialisable node metadata for a primitive. */
export function createNodeMeta(kind, overrides = {}) {
  const primitive = getPrimitive(kind);
  if (!primitive) throw new Error(`Unknown system design primitive: ${kind}`);
  return {
    kind: primitive.kind,
    category: primitive.category,
    label: primitive.label,
    subtitle: primitive.subtitle,
    accent: primitive.accent,
    protocol: primitive.defaultProtocol,
    replicas: primitive.replicas,
    capacityPerReplica: primitive.capacityPerReplica,
    manualRps: 0,
    baseLatencyMs: primitive.baseLatencyMs,
    cacheHitRate: primitive.cacheHitRate,
    port: primitive.port,
    image: primitive.image,
    text: "",
    health: "healthy",
    ...overrides,
  };
}
