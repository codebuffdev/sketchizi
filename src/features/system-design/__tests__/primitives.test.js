import test from "node:test";
import assert from "node:assert/strict";
import {
  PRIMITIVES, PALETTE_PRIMITIVES, CATEGORIES, ACCENTS, PROTOCOLS, PALETTE_COUNT, INFRASTRUCTURE_COUNT,
  createNodeMeta, filterPalette, getPrimitive, getPrimitiveForShortcut, primitivesByCategory,
} from "../primitives.js";

const EXPECTED = {
  traffic: ["Client", "Load balancer", "CDN", "Edge compute"],
  compute: ["Service", "Worker", "Queue", "Retry queue", "Transcoder"],
  data: ["Database", "Cache", "Write-behind cache", "Read replicas", "Sharded store"],
  specialised: ["Object storage", "Search index", "Time-series store", "Graph database", "Vector database", "Cold storage"],
  messaging: ["Stream broker", "Pub/sub topic", "WebSocket gateway", "Lambda", "Cron job"],
  control: ["Rate limiter", "Load shedder", "Circuit breaker", "Bulkhead", "Autoscaler", "Region", "API gateway", "Sidecar proxy"],
  annotate: ["Note", "Section"],
};

test("palette ships 33 infrastructure components + 2 annotation tools in 7 ordered categories", () => {
  assert.deepEqual(CATEGORIES.map((c) => c.label), ["TRAFFIC", "COMPUTE", "DATA", "SPECIALISED STORES", "MESSAGING", "CONTROL", "ANNOTATE"]);
  for (const [category, labels] of Object.entries(EXPECTED)) {
    assert.deepEqual(PALETTE_PRIMITIVES.filter((p) => p.category === category).map((p) => p.label), labels, category);
  }
  assert.equal(PALETTE_COUNT, 35);
  assert.equal(INFRASTRUCTURE_COUNT, 33);
  assert.equal(new Set(PRIMITIVES.map((p) => p.kind)).size, PRIMITIVES.length);
  assert.ok(PRIMITIVES.filter((p) => p.hidden).every((p) => getPrimitive(p.kind)), "legacy kinds still resolve");
  assert.deepEqual(PRIMITIVES.slice(0, PALETTE_COUNT).map((p) => p.kind), PALETTE_PRIMITIVES.map((p) => p.kind), "hidden legacy kinds sort last");
});

test("every primitive defines complete default metadata", () => {
  for (const p of PRIMITIVES) {
    assert.ok(ACCENTS.includes(p.accent), `${p.kind} accent`);
    assert.ok(PROTOCOLS.includes(p.defaultProtocol), `${p.kind} protocol`);
    assert.ok(p.replicas >= 1 && p.capacityPerReplica > 0 && p.port > 0 && p.image, `${p.kind} numeric defaults`);
    assert.ok(p.cacheHitRate >= 0 && p.cacheHitRate <= 1);
  }
  const redis = PRIMITIVES.find((p) => p.kind === "redis");
  assert.equal(redis.defaultProtocol, "RESP");
  assert.ok(redis.cacheHitRate > 0 && redis.cache);
  assert.ok(getPrimitive("write-behind-cache").cache);
  assert.ok(PRIMITIVES.find((p) => p.kind === "cdn").cacheHitRate > 0);
  assert.equal(PRIMITIVES.find((p) => p.kind === "sql").defaultProtocol, "SQL");
  assert.equal(PRIMITIVES.find((p) => p.kind === "queue").defaultProtocol, "Kafka");
  assert.equal(PRIMITIVES.find((p) => p.kind === "microservice").defaultProtocol, "gRPC");
});

test("every category owns one tone and none is purple-family", () => {
  assert.equal(new Set(CATEGORIES.map((c) => c.tone)).size, 7, "distinct category accents");
  for (const c of CATEGORIES) assert.ok(ACCENTS.includes(c.tone), c.id);
  assert.ok(!JSON.stringify([PRIMITIVES, CATEGORIES, ACCENTS]).match(/purple|violet|indigo|magenta/i));
  for (const p of PALETTE_PRIMITIVES.filter((item) => item.kind !== "note")) {
    assert.equal(p.accent, CATEGORIES.find((c) => c.id === p.category).tone, `${p.kind} uses its category tone`);
  }
});

test("shortcuts 1-9 map to the first nine palette entries; 0 and 10+ map to nothing", () => {
  assert.equal(getPrimitiveForShortcut("1").kind, "client");
  assert.equal(getPrimitiveForShortcut("9").kind, PALETTE_PRIMITIVES[8].kind);
  assert.equal(getPrimitiveForShortcut("0"), null);
  assert.equal(getPrimitiveForShortcut("a"), null);
});

test("createNodeMeta copies defaults and rejects unknown kinds", () => {
  const meta = createNodeMeta("redis", { label: "Session cache" });
  assert.equal(meta.label, "Session cache");
  assert.equal(meta.health, "healthy");
  assert.throws(() => createNodeMeta("nope"));
  assert.equal(primitivesByCategory().flatMap((c) => c.items).length, 35);
});

test("live palette search matches labels, categories and aliases and hides empty categories", () => {
  const only = (query) => filterPalette(query).groups.flatMap((g) => g.items.map((i) => i.label));
  assert.deepEqual(only("kafka"), ["Stream broker"]);
  assert.deepEqual(only("s3"), ["Object storage"]);
  assert.deepEqual(only("redis"), ["Cache"]);
  assert.deepEqual(only("elastic"), ["Search index"]);
  assert.equal(filterPalette("control").groups.length, 1, "category-name search keeps only the matching header");
  assert.equal(filterPalette("control").groups.find((g) => g.id === "control").items.length, 8);
  assert.equal(filterPalette("").total, 35);
  assert.equal(filterPalette("zzzz").total, 0);
  assert.equal(filterPalette("zzzz").groups.length, 0);
  for (const g of filterPalette("db").groups) assert.ok(g.items.length > 0);
});

test("preserved legacy kinds keep their role, category family, capacity and p95 defaults", () => {
  const expected = {
    "read-replica": ["Async read scaling", 6000, 12],
    pubsub: ["Fan-out topics", 25000, 6],
    "stream-processor": ["Flink · Kafka Streams", 12000, 22],
    warehouse: ["ClickHouse · BigQuery", 8000, 45],
    "websocket-gateway": ["Stateful · Live push", 15000, 9],
    "external-api": ["Stripe · LLM · Rate-limited", 2000, 240],
  };
  for (const [kind, [subtitle, capacity, p95]] of Object.entries(expected)) {
    const primitive = PRIMITIVES.find((item) => item.kind === kind);
    assert.ok(primitive, kind);
    assert.equal(primitive.subtitle, subtitle);
    assert.equal(primitive.capacityPerReplica, capacity);
    assert.equal(primitive.baseLatencyMs, p95);
  }
});
