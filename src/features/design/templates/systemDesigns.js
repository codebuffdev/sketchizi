// The systems people are asked to design in interviews, each as one drawing of our own. Pure data for drawArchitecture(), and three
// that are not boxes and arrows: a hash ring, the bits of an ID, and the numbers for an estimate.
import { INK, MUTED, TONES, arrowPart, cardPart, measureText, textPart } from "../../devops/diagramParts.js";
import { card } from "./architectureDrawing.js";

const system = (title, about, icon, tone, cards, links) => ({ boxes: [{ title, about, icon, tone, cards }], links });

export const SYSTEM_DESIGNS = {
  "scale-up": system("Scale to millions", "Keep the servers stateless; let everything slow wait in a queue", "chart", "workload", [
    card("cdn", 0, 0, "entry", "globe", "CDN", "Pictures, scripts"),
    card("user", 0, 1, "other", "user", "Client", "Users"),
    card("balancer", 0, 2, "entry", "nginx", "Load balancer", "One address", "Skips sick servers"),
    card("workers", 1, 0, "service", "gear", "Workers", "Slow jobs", "Mail, thumbnails"),
    card("queue", 1, 1, "config", "queue", "Queue", "Jobs"),
    card("web", 1, 2, "workload", "server", "Web servers", "Stateless", "Add more when busy"),
    card("cache", 2, 0, "config", "redis", "Cache", "Hot data, sessions"),
    card("replicas", 2, 1, "storage", "database", "Read replicas", "Most reads"),
    card("primary", 2, 2, "storage", "database", "Primary database", "All writes", "Shard when too big"),
  ], [["user", "cdn"], ["user", "balancer"], ["balancer", "web"], ["web", "queue"], ["queue", "workers"], ["web", "cache"], ["web", "replicas"], ["web", "primary"], ["primary", "replicas", true]]),
  "rate-limiter": system("Rate limiter", "Say no early, before the servers get busy", "shield", "access", [
    card("rules", 0, 0, "config", "file", "Rules", "5 logins a minute", "Per user, IP or route"),
    card("client", 0, 1, "other", "user", "Client", "App or script"),
    card("cached", 1, 0, "config", "gear", "In memory", "Rules cache"),
    card("limiter", 1, 1, "access", "shield", "Middleware", "Rate limiter", "Token bucket per key"),
    card("counters", 1, 2, "storage", "redis", "Counters", "One per key", "Count in one atomic step", "Expire by themselves"),
    card("refused", 2, 0, "access", "stop", "Too many", "429", "Says when to try again"),
    card("api", 2, 1, "workload", "server", "Allowed", "API servers"),
    card("later", 2, 2, "service", "queue", "Optional", "Do it later"),
  ], [["rules", "cached"], ["client", "limiter"], ["cached", "limiter"], ["limiter", "counters"], ["limiter", "refused", true], ["limiter", "api"], ["limiter", "later", true]]),
  "key-value-store": {
    boxes: [
      { title: "Key-value store", about: "3 copies: write to 2, read from 2", icon: "key", tone: "workload", cards: [
        card("client", 0, 0, "other", "user", "Client", "get, put"),
        card("coordinator", 0, 1, "entry", "split", "Any node", "Coordinator", "Hashes the key", "Newest version wins"),
        card("gossip", 0, 2, "access", "chat", "Gossip", "Who is alive?", "No master to lose"),
        card("a", 1, 0, "storage", "server", "Copy 1", "Node A"),
        card("b", 1, 1, "storage", "server", "Copy 2", "Node B"),
        card("c", 1, 2, "storage", "server", "Copy 3", "Node C", "Down? Others keep notes"),
      ] },
      { title: "Inside a node", about: "How one write is stored", icon: "server", tone: "storage", side: true, cards: [
        card("log", 2, 0, "config", "file", "First, on disk", "Commit log"),
        card("memory", 2, 1, "service", "gear", "Then, in memory", "Sorted table"),
        card("files", 2, 2, "storage", "database", "When full", "Sorted files", "Bloom filter finds the key"),
      ] },
    ],
    links: [["client", "coordinator"], ["coordinator", "gossip", true], ["coordinator", "a"], ["coordinator", "b"], ["coordinator", "c"], ["a", "log"], ["log", "memory"], ["memory", "files"]],
  },
  "web-crawler": system("Web crawler", "A loop: fetch a page, keep it, queue the links on it", "globe", "service", [
    card("seeds", 0, 0, "other", "file", "Start", "Seed addresses"),
    card("frontier", 0, 1, "config", "queue", "To visit", "URL frontier", "Important sites first", "One request a host"),
    card("fetch", 0, 2, "workload", "gear", "Workers", "Downloader", "Obeys robots.txt", "Caches DNS"),
    card("links", 1, 0, "workload", "split", "Worker", "Link extractor"),
    card("known", 1, 1, "access", "shield", "Same page twice?", "Content seen", "Compares hashes"),
    card("parser", 1, 2, "workload", "file", "Worker", "Parser", "Drops broken pages"),
    card("filter", 2, 0, "service", "shield", "Rules", "URL filter", "Types, blocked sites"),
    card("seen", 2, 1, "config", "key", "Bloom filter", "URL seen"),
    card("pages", 2, 2, "storage", "database", "Storage", "Pages"),
  ], [["seeds", "frontier"], ["frontier", "fetch"], ["fetch", "parser"], ["parser", "known"], ["known", "links"], ["known", "pages"], ["links", "filter"], ["filter", "seen"], ["seen", "frontier", true]]),
  "notification-system": system("Notifications", "Queues keep a slow provider from blocking the others", "bell", "access", [
    card("services", 0, 0, "other", "server", "Senders", "Your services", "Orders, billing, chat"),
    card("api", 0, 1, "entry", "gear", "Service", "Notification API", "Checks, templates, limits"),
    card("users", 0, 2, "storage", "database", "Database and cache", "Devices, opt-outs"),
    card("queues", 1, 0, "config", "queue", "One per channel", "Queues"),
    card("workers", 1, 1, "workload", "gear", "Workers", "Senders", "Retry, then give up"),
    card("log", 1, 2, "storage", "file", "Log", "Sent messages", "No message twice"),
    card("push", 2, 0, "service", "bell", "Phone", "APNs and FCM"),
    card("sms", 2, 1, "service", "chat", "Text message", "SMS provider"),
    card("mail", 2, 2, "service", "mail", "Email", "Mail provider"),
  ], [["services", "api"], ["api", "users"], ["api", "queues"], ["queues", "workers"], ["workers", "log"], ["workers", "push"], ["workers", "sms"], ["workers", "mail"]]),
  "news-feed": system("News feed", "Write a post into the friends' feeds, so that reading is one lookup", "file", "workload", [
    card("app", 0, 0, "other", "user", "Client", "Phone and web"),
    card("web", 0, 1, "entry", "server", "Web servers", "Sign-in, limits"),
    card("graph", 0, 2, "storage", "neo4j", "Graph database", "Who follows whom"),
    card("feed", 1, 0, "workload", "server", "Read", "Feed service"),
    card("post", 1, 1, "workload", "server", "Write", "Post service"),
    card("fanout", 1, 2, "service", "split", "Fan-out", "To each friend", "Not for the very famous"),
    card("ids", 2, 0, "config", "redis", "Feed cache", "Post IDs per user"),
    card("posts", 2, 1, "storage", "database", "Database and cache", "Posts, people"),
    card("workers", 2, 2, "service", "gear", "Queue and workers", "Fan-out jobs"),
  ], [["app", "web"], ["web", "feed"], ["web", "post"], ["feed", "ids"], ["feed", "posts"], ["post", "posts"], ["post", "fanout"], ["fanout", "graph", true], ["fanout", "workers"]]),
  "url-shortener": {
    boxes: [{ title: "URL shortener", about: "100 reads for every write: keep reads in the cache", icon: "globe", tone: "entry", cards: [
      card("user", 0, 0, "other", "user", "Client", "Browser"),
      card("balancer", 0, 1, "entry", "nginx", "Load balancer", "sho.rt"),
      card("redirect", 1, 0, "workload", "go", "Service", "redirect", "GET /abc123 → 302"),
      card("create", 1, 1, "workload", "go", "Service", "create", "POST /links"),
      card("keys", 1, 2, "service", "key", "Key service", "Unused codes", "7 characters, base 62"),
      card("clicks", 2, 0, "access", "clickhouse", "Analytics", "clicks"),
      card("cache", 2, 1, "config", "redis", "Cache", "Hot links", "code → URL, 24 h"),
      card("db", 2, 2, "storage", "cassandra", "Database", "links", "code, url, owner"),
    ] }],
    links: [["user", "balancer"], ["balancer", "redirect"], ["balancer", "create"], ["redirect", "clicks", true], ["redirect", "cache"], ["cache", "db"], ["create", "keys"], ["keys", "db"]],
  },
  "chat-app": {
    boxes: [{ title: "Chat app", about: "A message is stored first, then sent to who is online", icon: "chat", tone: "service", cards: [
      card("app", 0, 0, "other", "user", "Client", "Phone and web"),
      card("gateway", 0, 1, "entry", "node", "WebSocket", "gateway", "50k connections each"),
      card("presence", 1, 0, "config", "redis", "Presence", "Who is online"),
      card("messages", 1, 1, "workload", "go", "Service", "messages", "In order per chat"),
      card("db", 2, 0, "storage", "cassandra", "Database", "messages", "Key: chat, time"),
      card("bus", 2, 1, "config", "nats", "Pub/sub", "deliver"),
      card("push", 2, 2, "access", "bell", "Push", "APNs and FCM", "Only when offline"),
    ] }],
    links: [["app", "gateway"], ["gateway", "presence"], ["gateway", "messages"], ["messages", "db"], ["messages", "bus"], ["bus", "push"]],
  },
  "search-autocomplete": system("Search autocomplete", "Answers come from memory; the counting happens later", "search", "entry", [
    card("user", 0, 0, "other", "user", "Each key press", "Search box", "Browser caches too"),
    card("logs", 0, 1, "config", "file", "One in a thousand", "Search logs"),
    card("count", 0, 2, "service", "gear", "Every week", "Counters"),
    card("api", 1, 0, "entry", "server", "Service", "Suggestions", "Under 100 ms"),
    card("filter", 1, 1, "access", "shield", "Filter", "Unwanted words"),
    card("totals", 1, 2, "storage", "database", "Table", "Word, week, count"),
    card("cache", 2, 0, "config", "redis", "Trie in memory", "Top 5 per prefix"),
    card("trie", 2, 1, "storage", "database", "Database", "Saved trie", "Shard by first letters"),
    card("build", 2, 2, "workload", "gear", "Workers", "Trie builder"),
  ], [["user", "api"], ["api", "cache"], ["api", "filter"], ["user", "logs", true], ["logs", "count"], ["count", "totals"], ["totals", "build"], ["build", "trie"], ["trie", "cache"]]),
  "video-upload": {
    boxes: [{ title: "Video upload", about: "The upload never waits for the encoding", icon: "film", tone: "workload", cards: [
      card("raw", 0, 0, "storage", "minio", "Object storage", "Originals"),
      card("user", 0, 1, "other", "user", "Client", "Creator"),
      card("api", 0, 2, "entry", "node", "Service", "upload-api", "Gives a signed link"),
      card("workers", 1, 1, "workload", "docker", "Workers", "ffmpeg", "1080p, 720p, 480p", "Grow with the queue"),
      card("queue", 1, 2, "config", "rabbitmq", "Queue", "encode jobs"),
      card("cdn", 2, 0, "entry", "globe", "CDN", "Viewers"),
      card("out", 2, 1, "storage", "minio", "Object storage", "Finished videos"),
      card("meta", 2, 2, "storage", "postgres", "Database", "videos", "status, length, owner"),
    ] }],
    links: [["user", "raw"], ["user", "api"], ["api", "queue"], ["raw", "workers"], ["queue", "workers"], ["workers", "out"], ["workers", "meta"], ["out", "cdn"]],
  },
  "file-sync": system("File sync", "Files go up in blocks; only changed blocks are sent again", "file", "service", [
    card("blocks", 0, 0, "workload", "gear", "Block servers", "Split, zip, encrypt", "4 MB a block"),
    card("app", 0, 1, "other", "user", "Client", "Laptop"),
    card("api", 0, 2, "entry", "server", "API servers", "Files, sharing"),
    card("cloud", 1, 0, "storage", "minio", "Object storage", "Blocks", "Same block, stored once"),
    card("meta", 1, 1, "storage", "postgres", "Database", "Names, versions"),
    card("notify", 1, 2, "service", "bell", "Notifications", "A file changed", "Long polling"),
    card("cold", 2, 0, "storage", "database", "Cold storage", "Not opened lately"),
    card("others", 2, 1, "other", "user", "Client", "Other devices"),
    card("offline", 2, 2, "config", "queue", "Queue", "Devices offline"),
  ], [["app", "blocks"], ["app", "api"], ["blocks", "cloud"], ["cloud", "cold", true], ["api", "meta"], ["api", "notify"], ["notify", "others"], ["notify", "offline"], ["offline", "others", true]]),
  "nearby-places": system("Nearby places", "Many searches, few changes: two services that scale apart", "pin", "service", [
    card("app", 0, 0, "other", "user", "Client", "Cafes near me"),
    card("balancer", 0, 1, "entry", "nginx", "Load balancer", "By path"),
    card("search", 1, 0, "workload", "search", "Read only", "Location service", "Own cell and 8 around it"),
    card("business", 1, 1, "workload", "server", "Read and write", "Business service"),
    card("cells", 2, 0, "config", "redis", "Geohash cache", "Cell → place IDs"),
    card("details", 2, 1, "config", "redis", "Cache", "Place details"),
    card("db", 2, 2, "storage", "database", "Primary, replicas", "Places", "Caches filled at night"),
  ], [["app", "balancer"], ["balancer", "search"], ["balancer", "business"], ["search", "cells"], ["search", "details"], ["business", "details"], ["business", "db"], ["db", "details", true]]),
  "nearby-friends": system("Nearby friends", "Every phone sends its place each 30 seconds", "pin", "access", [
    card("app", 0, 0, "other", "user", "Client", "Phone"),
    card("balancer", 0, 1, "entry", "nginx", "Load balancer", "Keeps connections"),
    card("history", 1, 0, "storage", "cassandra", "History", "Old places"),
    card("socket", 1, 1, "workload", "server", "WebSocket servers", "One per phone", "Works out the distance"),
    card("api", 1, 2, "workload", "server", "API servers", "Friends, settings"),
    card("latest", 2, 0, "config", "redis", "Cache", "Latest places", "Gone after 10 minutes"),
    card("channels", 2, 1, "config", "redis", "Pub/sub", "Channel per user", "Friends listen to it"),
    card("users", 2, 2, "storage", "database", "Database", "Users, friends"),
  ], [["app", "balancer"], ["balancer", "socket"], ["balancer", "api"], ["socket", "history"], ["socket", "latest"], ["socket", "channels"], ["api", "users"]]),
  "maps": system("Maps and routes", "The map is ready-made tiles; only the route is worked out", "pin", "storage", [
    card("tiles", 0, 0, "entry", "globe", "CDN", "Map tiles", "One set per zoom level"),
    card("app", 0, 1, "other", "user", "Client", "Phone"),
    card("balancer", 0, 2, "entry", "nginx", "Load balancer", "API"),
    card("geocode", 1, 0, "service", "pin", "Geocoding", "Address → point"),
    card("navigation", 1, 1, "workload", "server", "Service", "Navigation"),
    card("location", 1, 2, "workload", "server", "Service", "Live locations", "Sent in batches"),
    card("roads", 2, 0, "storage", "minio", "Object storage", "Road graph", "Cut into tiles"),
    card("route", 2, 1, "service", "split", "Service", "Route planner", "Shortest paths, then ranks"),
    card("traffic", 2, 2, "config", "kafka", "Stream", "Traffic, arrival"),
  ], [["app", "tiles"], ["app", "balancer"], ["balancer", "navigation"], ["balancer", "location"], ["navigation", "geocode"], ["navigation", "route"], ["route", "roads"], ["location", "traffic"], ["traffic", "route"]]),
  "message-queue": system("Message queue", "A topic is cut into partitions; order holds within one", "queue", "config", [
    card("producer", 0, 0, "other", "server", "Producer", "Sends in batches", "Same key, same partition"),
    card("registry", 0, 1, "access", "etcd", "Coordination", "Who leads what"),
    card("one", 1, 0, "config", "queue", "Broker 1", "Partition 1", "Copies on 2 and 3"),
    card("two", 1, 1, "config", "queue", "Broker 2", "Partition 2", "Copies on 1 and 3"),
    card("three", 1, 2, "config", "queue", "Broker 3", "Partition 3", "Copies on 1 and 2"),
    card("a", 2, 0, "workload", "gear", "Consumer group", "Consumer A", "Reads 1 and 2"),
    card("b", 2, 1, "workload", "gear", "Consumer group", "Consumer B", "Reads 3"),
    card("offsets", 2, 2, "storage", "database", "Saved offsets", "Read up to here"),
  ], [["producer", "registry", true], ["producer", "one"], ["producer", "two"], ["producer", "three"], ["one", "a"], ["two", "a"], ["three", "b"], ["b", "offsets", true]]),
  "monitoring": system("Metrics and alerts", "Collect, store by time, and wake someone up", "chart", "storage", [
    card("sources", 0, 0, "other", "server", "Sources", "Servers, databases"),
    card("collect", 0, 1, "workload", "prometheus", "Collectors", "Pull every 10 s"),
    card("discover", 0, 2, "access", "etcd", "Discovery", "Which servers?"),
    card("stream", 1, 0, "service", "gear", "Consumers", "Sum per minute"),
    card("queue", 1, 1, "config", "kafka", "Queue", "Nothing gets lost"),
    card("alerts", 1, 2, "access", "bell", "Alert manager", "Rules", "Groups, waits, repeats"),
    card("series", 2, 0, "storage", "influxdb", "Time series", "Metrics", "Old data gets coarser"),
    card("query", 2, 1, "workload", "grafana", "Query service", "Dashboards"),
    card("people", 2, 2, "service", "mail", "Channels", "Mail, phone, chat"),
  ], [["collect", "sources"], ["collect", "discover", true], ["collect", "queue"], ["queue", "stream"], ["stream", "series"], ["query", "series"], ["alerts", "query"], ["alerts", "people"]]),
  "ad-clicks": system("Ad click counting", "Count within a minute; keep the raw clicks to count again", "chart", "config", [
    card("clicks", 0, 0, "other", "user", "Source", "Ad clicks", "1 billion a day"),
    card("raw", 0, 1, "config", "kafka", "Queue", "Raw clicks"),
    card("archive", 0, 2, "storage", "minio", "Storage", "All raw clicks"),
    card("board", 1, 0, "workload", "grafana", "Query service", "Clicks per ad"),
    card("sum", 1, 1, "service", "gear", "Stream job", "Sum per minute", "Waits for late clicks"),
    card("again", 1, 2, "service", "gear", "Batch job", "Count again", "After a mistake"),
    card("totals", 2, 0, "storage", "clickhouse", "Database", "Totals, top 100"),
    card("second", 2, 1, "config", "kafka", "Queue", "Results", "Each exactly once"),
  ], [["clicks", "raw"], ["raw", "archive"], ["raw", "sum"], ["archive", "again"], ["again", "sum"], ["sum", "second"], ["second", "totals"], ["board", "totals"]]),
  "hotel-booking": system("Hotel booking", "The last room must not be sold twice", "bed", "service", [
    card("guest", 0, 0, "other", "user", "Client", "Guest"),
    card("gateway", 0, 1, "entry", "nginx", "API gateway", "Sign-in, limits"),
    card("hotels", 1, 0, "workload", "server", "Service", "Hotels, rooms"),
    card("booking", 1, 1, "workload", "server", "Service", "Reservations", "Same request, one booking"),
    card("rates", 1, 2, "workload", "server", "Service", "Prices", "Another one each day"),
    card("cache", 2, 0, "config", "redis", "Cache", "Hotel pages"),
    card("db", 2, 1, "storage", "postgres", "Database", "Rooms left per day", "Version check, no overselling"),
    card("payment", 2, 2, "access", "money", "Service", "Payment"),
  ], [["guest", "gateway"], ["gateway", "hotels"], ["gateway", "booking"], ["hotels", "cache"], ["booking", "rates"], ["booking", "db"], ["booking", "payment"]]),
  "email-service": system("Email service", "Mail in, mail out, and a mailbox that never loses one", "mail", "workload", [
    card("client", 0, 0, "other", "user", "Client", "Webmail"),
    card("web", 0, 1, "entry", "server", "Web servers", "Send, read, search"),
    card("live", 0, 2, "service", "bell", "WebSocket servers", "New mail"),
    card("outbox", 1, 0, "config", "queue", "Queue", "Outgoing"),
    card("store", 1, 1, "storage", "cassandra", "Database", "Mailboxes", "One partition per user"),
    card("check", 1, 2, "access", "shield", "Workers", "Spam, viruses"),
    card("send", 2, 0, "workload", "mail", "SMTP servers", "To the world", "Slow start per address"),
    card("search", 2, 1, "storage", "elasticsearch", "Index", "Search", "Files in object storage"),
    card("receive", 2, 2, "workload", "mail", "SMTP servers", "From the world"),
  ], [["client", "web"], ["web", "outbox"], ["outbox", "send"], ["web", "store"], ["receive", "check"], ["check", "store"], ["check", "live"], ["store", "search"]]),
  "object-storage": system("Object storage", "Names in a database, bytes on many disks", "database", "storage", [
    card("client", 0, 0, "other", "user", "Client", "PUT /photos/cat.jpg"),
    card("api", 0, 1, "entry", "server", "API service", "Stateless"),
    card("access", 0, 2, "access", "shield", "Access", "May they?"),
    card("meta", 1, 0, "workload", "server", "Service", "Metadata"),
    card("data", 1, 1, "workload", "split", "Service", "Data router", "Gives each object an ID"),
    card("placement", 1, 2, "service", "pin", "Placement", "Which disks?", "Heartbeat from each"),
    card("names", 2, 0, "storage", "database", "Database", "Bucket, name → ID"),
    card("primary", 2, 1, "storage", "server", "Data node", "First copy", "Small ones share a file"),
    card("copies", 2, 2, "storage", "server", "Data nodes", "Two more copies", "In other buildings"),
  ], [["client", "api"], ["api", "access", true], ["api", "meta"], ["api", "data"], ["meta", "names"], ["data", "placement", true], ["data", "primary"], ["primary", "copies"]]),
  "leaderboard": system("Game leaderboard", "A sorted set knows the rank of millions at once", "chart", "entry", [
    card("player", 0, 0, "other", "user", "Client", "Player"),
    card("game", 0, 1, "workload", "server", "Game service", "Checks the win", "Never trust the phone"),
    card("events", 0, 2, "config", "kafka", "Queue", "Also: push, stats"),
    card("board", 1, 1, "workload", "server", "Service", "Leaderboard"),
    card("points", 1, 2, "storage", "mysql", "Database", "Points, names", "Can rebuild the ranks"),
    card("top", 2, 0, "config", "redis", "Cache", "Top 10 details"),
    card("ranks", 2, 1, "config", "redis", "Sorted set", "Ranks this month", "Split by score when huge"),
    card("replica", 2, 2, "config", "redis", "Replica", "Takes over"),
  ], [["player", "game"], ["game", "events"], ["game", "board"], ["board", "points"], ["board", "top"], ["board", "ranks"], ["ranks", "replica", true]]),
  "payment-system": system("Payment system", "Pay once, even when a request is sent twice", "money", "storage", [
    card("checkout", 0, 0, "other", "user", "Client", "Checkout"),
    card("payment", 0, 1, "workload", "server", "Service", "Payments", "Checks for fraud"),
    card("db", 0, 2, "storage", "postgres", "Database", "Payment orders", "One key per order"),
    card("wallet", 1, 0, "storage", "money", "Service", "Seller balance"),
    card("executor", 1, 1, "workload", "gear", "Service", "Executor", "Retries with the same key"),
    card("ledger", 1, 2, "storage", "file", "Ledger", "Every cent, twice", "From one, to another"),
    card("schemes", 2, 0, "other", "money", "Outside", "Card networks"),
    card("provider", 2, 1, "entry", "globe", "Outside", "Payment provider", "Keeps the card numbers"),
    card("compare", 2, 2, "access", "shield", "Each night", "Compare the books"),
  ], [["checkout", "payment"], ["payment", "db"], ["payment", "executor"], ["executor", "wallet"], ["executor", "ledger"], ["executor", "provider"], ["provider", "schemes"], ["provider", "compare", true], ["ledger", "compare"]]),
  "digital-wallet": system("Digital wallet", "Store what happened; the balance follows from it", "money", "config", [
    card("app", 0, 0, "other", "user", "Client", "Send € 5 to Sam"),
    card("wallet", 0, 1, "entry", "server", "Service", "Wallet API"),
    card("saga", 0, 2, "service", "split", "Two shards?", "Coordinator", "All steps, or undo them"),
    card("commands", 1, 0, "config", "queue", "Queue", "Commands"),
    card("machine", 1, 1, "workload", "gear", "State machine", "Enough money?", "Same input, same result"),
    card("events", 1, 2, "storage", "file", "Only ever added to", "Events"),
    card("balances", 2, 0, "config", "database", "Snapshot", "Balances now"),
    card("reads", 2, 1, "workload", "search", "Read side", "History, audits"),
    card("followers", 2, 2, "storage", "server", "Raft group", "Three copies", "Any one may fail"),
  ], [["app", "wallet"], ["wallet", "saga", true], ["wallet", "commands"], ["commands", "machine"], ["machine", "events"], ["machine", "balances"], ["events", "reads"], ["events", "followers"]]),
  "stock-exchange": system("Stock exchange", "One order after the other, in microseconds", "chart", "access", [
    card("broker", 0, 0, "other", "user", "Client", "Broker"),
    card("gateway", 0, 1, "entry", "shield", "Gateway", "Sign-in, limits"),
    card("orders", 0, 2, "workload", "gear", "Order manager", "Risk checks", "Is the money there?"),
    card("book", 1, 0, "storage", "file", "In memory", "Order book", "Best price, then oldest"),
    card("engine", 1, 1, "workload", "gear", "One thread", "Matching engine"),
    card("sequencer", 1, 2, "config", "queue", "Sequencer", "A number for each", "Replay gives the same"),
    card("data", 2, 0, "service", "chart", "Service", "Prices, candles"),
    card("publisher", 2, 1, "service", "split", "Publisher", "Market data", "To all at the same time"),
    card("reports", 2, 2, "storage", "database", "Reporter", "Trades, taxes"),
  ], [["broker", "gateway"], ["gateway", "orders"], ["orders", "sequencer"], ["sequencer", "engine"], ["engine", "book"], ["engine", "publisher"], ["publisher", "data"], ["engine", "reports"]]),
};

/* ------------------------------------------------------------------ not boxes and arrows */

const word = (x, y, text, size = 15, color = MUTED, extra) => textPart(x, y, text, size, color, extra);
const middle = (x, y, text, size, color, extra) => word(x - measureText(text, size) / 2, y - size * 0.62, text, size, color, extra);
const heading = (title, about) => [word(80, 30, title, 28, INK), word(80, 68, about)];
const panel = (x, y, width, height, title, tone, lines, size = 16) => [
  cardPart({ x, y, width, height }, tone), word(x + 22, y + 14, title, 21, TONES[tone][0]), word(x + 22, y + 52, lines.join("\n"), size, INK, { lineHeight: 1.6 }),
];

function hashRing(run) {
  const id = (name) => `tpl-${run}-${name}`;
  const [cx, cy, radius] = [330, 350, 190];
  const at = (degrees, r = radius) => [cx + r * Math.cos((degrees * Math.PI) / 180), cy + r * Math.sin((degrees * Math.PI) / 180)];
  const skeleton = [...heading("Consistent hashing", "Servers and keys share one ring; a key belongs to the next server clockwise"),
    { type: "ellipse", x: cx - radius, y: cy - radius, width: radius * 2, height: radius * 2, strokeColor: MUTED, backgroundColor: "transparent", strokeWidth: 2, strokeStyle: "dashed", roughness: 0 }];
  const ties = [];
  const servers = [["A", -90, "workload"], ["B", 0, "storage"], ["C", 90, "config"], ["D", 180, "entry"]];
  servers.forEach(([name, degrees, tone]) => {
    const [x, y] = at(degrees);
    skeleton.push({ ...cardPart({ x: x - 34, y: y - 34, width: 68, height: 68 }, tone), id: id(name), type: "ellipse", roundness: null, strokeWidth: 2, label: { text: name, fontSize: 24, fontFamily: 4, strokeColor: INK } });
  });
  [["1", -52, "B"], ["2", 38, "C"], ["3", 128, "D"], ["4", 218, "A"]].forEach(([name, degrees, to]) => {
    const target = servers.find(([server]) => server === to);
    const [x, y] = at(degrees);
    skeleton.push({ ...cardPart({ x: x - 9, y: y - 9, width: 18, height: 18 }, target[2]), type: "ellipse", roundness: null, backgroundColor: TONES[target[2]][0], fillStyle: "solid" });
    const [tx, ty] = at(degrees, radius - 48);
    skeleton.push(middle(tx, ty, `key ${name}`, 16, TONES[target[2]][0]));
    // Outside the ring, along it, from the key to its server.
    const path = [6, 18, 30].map((step) => at(degrees + step + 4, radius + 26));
    skeleton.push({ ...arrowPart(id(`way-${name}`), path, TONES[target[2]][0]), roundness: { type: 2 } });
  });
  skeleton.push(middle(cx, cy - 12, "clockwise", 18, MUTED), middle(cx, cy + 14, "and round again", 15, MUTED));
  skeleton.push(
    ...panel(640, 126, 470, 130, "Why a ring", "workload", ["hash(key) % 4 moves almost every key when a server", "joins. On the ring only its neighbour's keys move."]),
    ...panel(640, 276, 470, 130, "Virtual nodes", "storage", ["Put each server on the ring 100 times or more:", "even shares, and a big server can take more."]),
    ...panel(640, 426, 470, 130, "Copies", "config", ["Walk on to the next 3 different servers.", "Best in 3 different buildings."]),
  );
  return { skeleton, ties };
}

function uniqueId(run) {
  const skeleton = heading("Unique ID generator", "64 bits that sort by time, made on every server without asking another one");
  let x = 80;
  [["1", 60, "other", "always 0"], ["41", 420, "workload", "milliseconds since your own start date"], ["5", 130, "entry", "data center"], ["5", 130, "storage", "machine"], ["12", 260, "config", "counter within this millisecond"]].forEach(([bits, width, tone, name], index) => {
    const groupIds = [`tpl-${run}-bits-${index}`];
    skeleton.push(cardPart({ x, y: 124, width, height: 76 }, tone, { groupIds }), middle(x + width / 2, 162, bits, 26, INK, { groupIds }), middle(x + width / 2, 220, name, 15, TONES[tone][0], { groupIds }));
    x += width + 10;
  });
  [["What it gives", "workload", ["69 years of milliseconds", "32 data centers × 32 machines", "4,096 IDs a millisecond, each"]],
    ["What to watch", "access", ["A clock that jumps back: wait", "Two machines with one number", "Starts at your date, not at 1970"]],
    ["Other ways", "other", ["UUID: easy, 128 bits, no order", "Ticket server: one place to fail", "Steps of n: hard to add servers"]]].forEach(([title, tone, lines], index) => skeleton.push(...panel(80 + index * 350, 262, 340, 160, title, tone, lines)));
  skeleton.push(cardPart({ x: 80, y: 442, width: 1040, height: 58 }, "storage"), middle(600, 471, "id = (time − start) << 22  |  data center << 17  |  machine << 12  |  counter", 19, INK));
  return { skeleton };
}

function estimates() {
  const skeleton = heading("Numbers to know", "Round hard: an estimate has to be right to the power of ten, not to the digit");
  const table = (x, y, width, height, title, tone, rows) => {
    skeleton.push(cardPart({ x, y, width, height }, tone), word(x + 22, y + 14, title, 21, TONES[tone][0]));
    rows.forEach(([left, right], index) => skeleton.push(word(x + 22, y + 54 + index * 27, left, 16, INK), word(x + width - 22 - measureText(right, 16), y + 54 + index * 27, right, 16, TONES[tone][0])));
  };
  table(80, 116, 340, 206, "How long things take", "workload", [["Read from memory", "100 ns"], ["Read from an SSD", "0.1 ms"], ["Within a data center", "0.5 ms"], ["Seek on a hard disk", "10 ms"], ["Around the world and back", "150 ms"]]);
  table(440, 116, 340, 206, "How big things are", "storage", [["Kilobyte, KB", "a thousand bytes"], ["Megabyte, MB", "a million"], ["Gigabyte, GB", "a billion"], ["Terabyte, TB", "a trillion"], ["Petabyte, PB", "1,000 TB"]]);
  table(800, 116, 340, 206, "Down in a year", "access", [["90%", "37 days"], ["99%", "3.7 days"], ["99.9%", "8.8 hours"], ["99.99%", "53 minutes"], ["99.999%", "5 minutes"]]);
  skeleton.push(...panel(80, 342, 520, 170, "Requests a second", "entry", ["A day is about 100,000 seconds", "10 million users × 10 requests = 100 million a day", "100 million ÷ 100,000 = 1,000 a second", "At the busiest hour: 2 to 5 times that"]));
  skeleton.push(...panel(620, 342, 520, 170, "Storage", "config", ["1 million photos a day × 1 MB = 1 TB a day", "× 365 days × 5 years = about 2 PB", "× 3 copies = about 6 PB", "Hot 20% in the cache"]));
  return { skeleton };
}

export const SYSTEM_BOARDS = { "consistent-hashing": hashRing, "unique-id": uniqueId, "estimates": estimates };
