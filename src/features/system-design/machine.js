// The machine one copy of a part runs on: CPUs, memory and disk (GB). Pure.
// CPUs also scale the traffic one copy handles (see scaledCapacity); memory and disk are notes.

const LIMITS = { cpu: 1024, memory: 24576, disk: 1_000_000 };

/** What a new part starts with. Kinds that are not here run on somebody else's machines, so they have no size. */
const START = Object.freeze({
  "load-balancer": [2, 4], "api-gateway": [2, 4], "rate-limiter": [2, 4], "load-shedder": [2, 4], "circuit-breaker": [1, 1], bulkhead: [1, 1], "sidecar-proxy": [0.5, 0.5],
  microservice: [2, 4], worker: [2, 4], "cron-job": [1, 2], transcoder: [8, 16], "stream-processor": [4, 16], "websocket-gateway": [2, 8], auth: [2, 4],
  queue: [4, 16, 500], "retry-queue": [2, 8, 50], "stream-broker": [4, 16, 500], pubsub: [2, 4, 50],
  sql: [4, 16, 200], "read-replica": [4, 16, 200], nosql: [4, 16, 200], "sharded-store": [8, 32, 500], "timeseries-store": [4, 16, 500], "graph-database": [4, 32, 200], "vector-database": [4, 32, 100],
  search: [4, 16, 200], warehouse: [16, 64, 2000], redis: [2, 16], "write-behind-cache": [2, 16, 50], observability: [2, 8, 200],
});

export const hasMachine = (kind) => Object.hasOwn(START, kind);

export function startMachine(kind) {
  if (!hasMachine(kind)) return undefined;
  const [cpu, memory, disk] = START[kind];
  return { cpu, memory, ...(disk ? { disk } : {}) };
}

/** Only the numbers that are filled in; undefined when there are none. */
export function readMachine(value) {
  if (!value || typeof value !== "object") return undefined;
  const machine = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    const amount = Math.round(Number(value[key]) * 1000) / 1000;
    if (amount > 0) machine[key] = Math.min(max, amount);
  }
  return Object.keys(machine).length ? machine : undefined;
}

/** Redis runs its commands on one CPU, so more of them barely help a cache. */
const ONE_CPU = new Set(["redis", "write-behind-cache"]);
export const cpusScaleTraffic = (kind) => hasMachine(kind) && !ONE_CPU.has(kind);

/**
 * What one copy handles after its CPUs change: twice the CPUs, twice the requests. A rough rule, starting from the
 * number the part has now. Unchanged when there is no CPU count to compare with.
 */
export function scaledCapacity(kind, capacity, before, after) {
  if (!cpusScaleTraffic(kind)) return capacity;
  const from = readMachine(before)?.cpu, to = readMachine(after)?.cpu;
  return from && to && from !== to ? Math.max(1, Math.round((capacity * to) / from)) : capacity;
}

const size = (gb) => (gb >= 1000 ? `${Math.round(gb / 100) / 10} TB` : gb < 1 ? `${Math.round(gb * 1024)} MB` : `${gb} GB`);
export function machineText(value) {
  const machine = readMachine(value);
  if (!machine) return "";
  return [machine.cpu && `${machine.cpu} CPU`, machine.memory && size(machine.memory), machine.disk && `${size(machine.disk)} disk`].filter(Boolean).join(" · ");
}

/** The same sizes for Kubernetes ("500m", "512Mi", "4Gi"). */
export const cpuQuantity = (cpu) => (Number.isInteger(cpu) ? `"${cpu}"` : `${Math.round(cpu * 1000)}m`);
export const memoryQuantity = (gb) => (Number.isInteger(gb) ? `${gb}Gi` : `${Math.round(gb * 1024)}Mi`);
/** The lines of `deploy.resources` for Compose, which limits CPUs and memory but not the disk. */
export function composeLimits(value, indent) {
  const machine = readMachine(value);
  if (!machine?.cpu && !machine?.memory) return [];
  return [`${indent}resources:`, `${indent}  limits:`, ...(machine.cpu ? [`${indent}    cpus: "${machine.cpu}"`] : []), ...(machine.memory ? [`${indent}    memory: ${Math.round(machine.memory * 1024)}M`] : [])];
}
