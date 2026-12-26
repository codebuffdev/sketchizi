import { listPersonalTemplates } from "./personalTemplateStore.js";

// The templates that can be chosen. What each one draws is in templateDrawings.js, which is loaded when it is needed.
export const TEMPLATE_GROUPS = Object.freeze([["system-design", "System design"], ["dsa-patterns", "DSA patterns"], ["cloud", "Cloud"], ["diagrams", "Diagrams"], ["planning", "Planning"]]);

const row = (id, group, name, description, keywords) => Object.freeze({ id, group, name, description, keywords });
export const TEMPLATES = Object.freeze([
  row("design-interview", "system-design", "Design interview", "Questions, numbers, parts, trade-offs", "framework board requirements steps"),
  row("estimates", "system-design", "Numbers to know", "Latency, sizes, uptime, requests a second", "back of the envelope estimation capacity qps latency availability storage"),
  row("scale-up", "system-design", "Scale to millions", "From one server to replicas, cache and queue", "scaling zero to millions of users load balancer stateless"),
  row("rate-limiter", "system-design", "Rate limiter", "Token bucket, counters, 429", "throttling redis middleware"),
  row("consistent-hashing", "system-design", "Consistent hashing", "A ring of servers and virtual nodes", "hash ring sharding partition"),
  row("key-value-store", "system-design", "Key-value store", "Copies, quorum, commit log", "dynamo cassandra replication gossip quorum"),
  row("unique-id", "system-design", "Unique ID generator", "64 bits that sort by time", "snowflake uuid ticket server distributed"),
  row("url-shortener", "system-design", "URL shortener", "Redirect, cache, unused codes", "tinyurl cache redirect scalable"),
  row("web-crawler", "system-design", "Web crawler", "Frontier, downloader, seen before?", "spider search engine bfs bloom filter"),
  row("notification-system", "system-design", "Notification system", "Push, SMS and email through queues", "apns fcm push alerts"),
  row("news-feed", "system-design", "News feed", "Posts, fan-out, feed cache", "timeline facebook twitter social fanout"),
  row("chat-app", "system-design", "Chat app", "WebSockets, presence, push", "messages realtime whatsapp messenger"),
  row("search-autocomplete", "system-design", "Search autocomplete", "Trie in memory, weekly counts", "typeahead suggestions top k prefix"),
  row("video-upload", "system-design", "Video upload", "Queue, workers, storage, CDN", "youtube media streaming processing encoding transcoding"),
  row("file-sync", "system-design", "File sync", "Blocks, versions, notifications", "google drive dropbox cloud storage"),
  row("nearby-places", "system-design", "Nearby places", "Geohash cells, two services", "proximity service yelp quadtree location"),
  row("nearby-friends", "system-design", "Nearby friends", "Live places over pub/sub", "location websocket realtime"),
  row("maps", "system-design", "Maps and routes", "Tiles, route planner, traffic", "google maps navigation eta geocoding"),
  row("message-queue", "system-design", "Message queue", "Partitions, copies, consumer groups", "distributed kafka broker topic offset"),
  row("monitoring", "system-design", "Metrics and alerts", "Collect, store by time, alert", "monitoring time series prometheus grafana observability"),
  row("ad-clicks", "system-design", "Ad click counting", "Totals per minute, exactly once", "aggregation stream flink analytics"),
  row("hotel-booking", "system-design", "Hotel booking", "Rooms per day, no overselling", "reservation concurrency airbnb ticket"),
  row("email-service", "system-design", "Email service", "SMTP in and out, mailbox, search", "gmail distributed mail"),
  row("object-storage", "system-design", "Object storage", "Metadata, data nodes, copies", "s3 bucket blob erasure durability"),
  row("leaderboard", "system-design", "Game leaderboard", "Ranks from a sorted set", "gaming realtime redis score"),
  row("payment-system", "system-design", "Payment system", "Ledger, retries, nightly check", "stripe idempotency reconciliation psp"),
  row("digital-wallet", "system-design", "Digital wallet", "Events, balances, Raft copies", "event sourcing cqrs saga transfer transaction"),
  row("stock-exchange", "system-design", "Stock exchange", "Sequencer, matching, market data", "trading order book low latency"),
  row("two-pointers", "dsa-patterns", "Two pointers", "A pair in a sorted row", "pair sum 3sum container water palindrome"),
  row("sliding-window", "dsa-patterns", "Sliding window", "The best stretch of neighbours", "substring subarray longest shortest"),
  row("prefix-sum", "dsa-patterns", "Prefix sum", "Any stretch in one subtraction", "subarray sum range"),
  row("kadane", "dsa-patterns", "Best stretch so far", "Largest sum, with negatives", "kadane maximum subarray"),
  row("hash-map", "dsa-patterns", "Hash map", "Seen it before?", "two sum frequency count anagram dictionary"),
  row("binary-search", "dsa-patterns", "Binary search", "Throw away half each time", "sorted rotated log n lower bound"),
  row("search-the-answer", "dsa-patterns", "Search the answer", "The smallest that still works", "binary search on answer capacity minimum maximum"),
  row("merge-intervals", "dsa-patterns", "Merge intervals", "Overlaps become one", "meetings overlapping insert"),
  row("greedy", "dsa-patterns", "Greedy", "Take what ends first", "activity selection scheduling jobs"),
  row("monotonic-stack", "dsa-patterns", "Monotonic stack", "The next larger number", "next greater element histogram rain water temperatures"),
  row("fast-slow", "dsa-patterns", "Fast and slow", "Find a cycle in a list", "linked list cycle tortoise hare middle floyd"),
  row("reverse-list", "dsa-patterns", "Reverse a list", "Turn the arrows around", "linked list reversal"),
  row("top-k", "dsa-patterns", "Heap for the top k", "The k largest of many", "priority queue kth largest smallest"),
  row("backtracking", "dsa-patterns", "Backtracking", "Choose, go deeper, undo", "recursion subsets permutations combinations n queens sudoku"),
  row("tree-walks", "dsa-patterns", "Tree walks", "Pre, in, post and level order", "binary tree traversal dfs bfs"),
  row("search-tree", "dsa-patterns", "Search tree", "Smaller left, larger right", "bst binary search tree insert delete"),
  row("bfs", "dsa-patterns", "Breadth-first search", "The fewest steps in a maze", "bfs graph grid shortest path queue"),
  row("flood-fill", "dsa-patterns", "Depth-first search", "Count the islands", "dfs graph grid flood fill components"),
  row("topological-sort", "dsa-patterns", "Topological sort", "What comes first?", "graph dag course schedule kahn"),
  row("dijkstra", "dsa-patterns", "Shortest path", "Roads with lengths", "dijkstra graph weighted bellman ford"),
  row("union-find", "dsa-patterns", "Union-find", "Who belongs together?", "disjoint set dsu kruskal spanning tree graph"),
  row("trie", "dsa-patterns", "Trie", "Words that share letters", "prefix tree autocomplete strings"),
  row("dp-row", "dsa-patterns", "DP, one row", "Ways up the stairs", "dynamic programming climbing stairs house robber fibonacci"),
  row("dp-table", "dsa-patterns", "DP, a table", "Letters two words share", "dynamic programming lcs knapsack edit distance grid"),
  row("bits", "dsa-patterns", "Bits", "The one without a pair", "bit manipulation xor single number mask"),
  row("aws-web-app", "cloud", "AWS web app", "CDN, load balancer, app servers, database", "three tier 3-tier vpc network subnet ec2 rds cloudfront elasticache scalable"),
  row("serverless-api", "cloud", "Serverless API", "API Gateway, Lambda, DynamoDB", "aws cognito eventbridge functions"),
  row("event-driven", "cloud", "Event-driven orders", "Kafka between independent services", "microservices queue broker producer consumer events"),
  row("kubernetes", "cloud", "Kubernetes app", "Ingress, services, pods, storage", "k8s cluster deployment statefulset container"),
  row("flowchart", "diagrams", "Flowchart", "Questions, branches and ends", "process flow decision steps"),
  row("sequence", "diagrams", "Sequence diagram", "Who calls whom, in order", "uml login calls messages"),
  row("database", "diagrams", "Database", "Tables, keys and links", "erd er entity relationship sql schema"),
  row("retrospective", "planning", "Retrospective", "Sticky notes in four fields", "retro sprint team agile feedback"),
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
