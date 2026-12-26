// Drawings about the cloud: systems as boxes of cards with arrows. Pure.
import { card } from "./architectureDrawing.js";

const aws = (group, name) => `/aws-icons/Arch_${group}/32/Arch_${name}_32.svg`;
const NET = "Networking-Content-Delivery", EVENTS = "Application-Integration", DATA = "Databases";
const CLOUD = "/aws-icons/AWS-Cloud_32.svg";
const LAMBDA = aws("Compute", "AWS-Lambda");
const k8s = (kind) => `/kubernetes-icons/k8s--${kind}.svg`;
const IAM = "Security-Identity", MANAGE = "Management-Tools", ANALYTICS = "Analytics", BUILD = "Developer-Tools";
const EC2 = aws("Compute", "Amazon-EC2"), ECS = aws("Containers", "Amazon-Elastic-Container-Service"), REGISTRY = aws("Containers", "Amazon-Elastic-Container-Registry");
const VPC = aws(NET, "Amazon-Virtual-Private-Cloud"), TRANSIT = aws(NET, "AWS-Transit-Gateway"), BALANCER = aws(NET, "Elastic-Load-Balancing");
const S3 = aws("Storage", "Amazon-Simple-Storage-Service"), BACKUP = aws("Storage", "AWS-Backup");
const RDS = aws(DATA, "Amazon-RDS"), AURORA = aws(DATA, "Amazon-Aurora"), DYNAMO = aws(DATA, "Amazon-DynamoDB");
const QUEUE = aws(EVENTS, "Amazon-Simple-Queue-Service"), TOPIC = aws(EVENTS, "Amazon-Simple-Notification-Service"), WATCH = aws(MANAGE, "Amazon-CloudWatch");
const ACCOUNT = "/aws-icons/AWS-Account_32.svg";
const vpcPart = (name) => `/aws-icons/Res_Networking-Content-Delivery/Res_Amazon-VPC_${name}_48.svg`;
const DOOR = vpcPart("Internet-Gateway"), NAT = vpcPart("NAT-Gateway"), ENDPOINT = vpcPart("Endpoints");
const ROLE = "/aws-icons/Res_Security-Identity/Res_AWS-Identity-Access-Management_Role_48.svg";
export const CLOUD_SYSTEMS = {
  "aws-web-app": {
    boxes: [
      { title: "AWS", about: "eu-west-1 · at the edge", icon: CLOUD, tone: "other", cards: [
        card("dns", 0, 0, "entry", aws(NET, "Amazon-Route-53"), "Route 53", "shop.example.com"),
        card("cdn", 0, 1, "entry", aws(NET, "Amazon-CloudFront"), "CloudFront", "CDN", "Caches pages, images"),
        card("files", 0, 2, "storage", aws("Storage", "Amazon-Simple-Storage-Service"), "S3", "Static files"),
      ] },
      { title: "VPC", about: "10.0.0.0/16 · two availability zones", icon: aws(NET, "Amazon-Virtual-Private-Cloud"), tone: "entry", side: true, cards: [
        card("balancer", 1, 1, "service", aws(NET, "Elastic-Load-Balancing"), "Load balancer", "Public subnets", "HTTPS 443"),
        card("app", 1, 2, "workload", aws("Compute", "Amazon-EC2-Auto-Scaling"), "EC2 Auto Scaling", "App servers", "2 to 6 instances", "Private subnets"),
        card("cache", 2, 1, "config", aws(DATA, "Amazon-ElastiCache"), "ElastiCache", "Sessions"),
        card("db", 2, 2, "storage", aws(DATA, "Amazon-RDS"), "RDS PostgreSQL", "Main database", "Standby in zone B"),
      ] },
    ],
    links: [["dns", "cdn"], ["cdn", "files"], ["cdn", "balancer"], ["balancer", "app"], ["app", "cache"], ["app", "db"]],
  },
  "serverless-api": {
    boxes: [{ title: "Serverless API", about: "No servers to look after; pay per request", icon: CLOUD, tone: "other", cards: [
      card("auth", 0, 0, "access", aws("Security-Identity", "Amazon-Cognito"), "Cognito", "Sign-in", "Gives out tokens"),
      card("app", 0, 1, "other", "user", "Client", "Web and app"),
      card("api", 0, 2, "entry", aws(NET, "Amazon-API-Gateway"), "API Gateway", "/orders", "GET, POST", "Checks the token"),
      card("read", 1, 0, "workload", LAMBDA, "Lambda", "list-orders"),
      card("write", 1, 1, "workload", LAMBDA, "Lambda", "create-order"),
      card("db", 2, 0, "storage", aws(DATA, "Amazon-DynamoDB"), "DynamoDB", "orders", "Key: customer, date"),
      card("bus", 2, 1, "config", aws(EVENTS, "Amazon-EventBridge"), "EventBridge", "order.created"),
      card("mail", 2, 2, "workload", LAMBDA, "Lambda", "send-receipt"),
    ] }],
    links: [["app", "auth", true], ["app", "api"], ["api", "read"], ["api", "write"], ["read", "db"], ["write", "db"], ["write", "bus"], ["bus", "mail"]],
  },
  "event-driven": {
    boxes: [{ title: "Order events", about: "Services only know the events, not each other", icon: "split", tone: "config", cards: [
      card("shop", 0, 0, "other", "user", "Client", "Shop"),
      card("orders", 0, 1, "workload", "node", "Service", "orders", "Saves the order first"),
      card("topic", 0, 2, "config", "kafka", "Kafka topic", "order.events", "6 partitions", "Kept 7 days"),
      card("payments", 1, 0, "service", "java", "Consumer", "payments"),
      card("stock", 1, 1, "service", "go", "Consumer", "stock"),
      card("mail", 1, 2, "service", "python", "Consumer", "notifications"),
      card("paydb", 2, 0, "storage", "postgres", "PostgreSQL", "payments"),
      card("stockdb", 2, 1, "storage", "postgres", "PostgreSQL", "stock"),
      card("dead", 2, 2, "access", "bell", "Dead letters", "order.failed", "Retry by hand"),
    ] }],
    links: [["shop", "orders"], ["orders", "topic"], ["topic", "payments"], ["topic", "stock"], ["topic", "mail"], ["payments", "paydb"], ["stock", "stockdb"], ["mail", "dead", true]],
  },
  kubernetes: {
    boxes: [{ title: "shop", about: "Namespace · one address, two apps", icon: k8s("namespace"), tone: "workload", cards: [
      card("web", 0, 0, "service", k8s("service"), "Service", "web", "Port 80"),
      card("ingress", 0, 1, "entry", k8s("ingress"), "Ingress", "shop.example.com", "/ → web", "/api → api"),
      card("api", 0, 2, "service", k8s("service"), "Service", "api", "Port 8080"),
      card("webpods", 1, 0, "workload", k8s("deployment"), "Deployment", "web", "2 pods · nginx"),
      card("apipods", 1, 2, "workload", k8s("deployment"), "Deployment", "api", "3 to 10 pods"),
      card("config", 2, 0, "config", k8s("configmap"), "ConfigMap", "api-settings"),
      card("secret", 2, 1, "access", k8s("secret"), "Secret", "db-password"),
      card("db", 2, 2, "storage", k8s("statefulset"), "StatefulSet", "postgres", "1 pod · 20 GB disk"),
    ] }],
    links: [["ingress", "web"], ["ingress", "api"], ["web", "webpods"], ["api", "apipods"], ["apipods", "config", true], ["apipods", "secret", true], ["apipods", "db"]],
  },
  vpc: {
    boxes: [{ title: "Your network in the cloud", about: "VPC 10.0.0.0/16 · public and private subnets, the same again in a second zone", icon: aws(NET, "Amazon-Virtual-Private-Cloud"), tone: "entry", cards: [
      card("internet", 0, 0, "other", "globe", "Outside", "Internet"),
      card("gateway", 0, 1, "entry", DOOR, "Internet gateway", "The front door", "For public subnets only"),
      card("files", 0, 2, "storage", S3, "S3", "Files", "Not over the internet"),
      card("balancer", 1, 0, "service", BALANCER, "Public · 10.0.0.0/24", "Load balancer", "Lets 443 in"),
      card("nat", 1, 1, "service", NAT, "Public · 10.0.0.0/24", "NAT gateway", "Out, but never in"),
      card("endpoint", 1, 2, "config", ENDPOINT, "Gateway endpoint", "Shortcut to S3", "No charge"),
      card("app", 2, 0, "workload", EC2, "Private · 10.0.10.0/24", "App servers", "Only from the balancer"),
      card("db", 2, 1, "storage", RDS, "Private · 10.0.20.0/24", "Database", "Only from the app, 5432"),
    ] }],
    links: [["internet", "gateway"], ["gateway", "balancer"], ["balancer", "app"], ["app", "db"], ["app", "nat", true], ["nat", "gateway", true], ["app", "endpoint", true], ["endpoint", "files", true]],
  },
  "auto-scaling": {
    boxes: [{ title: "Auto scaling", about: "More servers when it is busy, fewer at night, and a broken one is replaced", icon: aws("Compute", "Amazon-EC2-Auto-Scaling"), tone: "workload", cards: [
      card("visitors", 0, 0, "other", "user", "Clients", "Visitors"),
      card("balancer", 0, 1, "service", BALANCER, "Load balancer", "Shares the work", "Knows new servers itself"),
      card("health", 0, 2, "access", "bell", "Health check", "GET /health", "No answer: replaced"),
      card("recipe", 1, 0, "config", "file", "Launch template", "How to make one", "Image, size, start script"),
      card("group", 1, 1, "workload", aws("Compute", "Amazon-EC2-Auto-Scaling"), "Auto Scaling group", "web", "At least 2, at most 10"),
      card("watch", 2, 2, "entry", WATCH, "CloudWatch", "Average CPU", "Every minute"),
      card("zoneA", 2, 0, "storage", EC2, "Zone A", "Servers 1 and 3"),
      card("zoneB", 2, 1, "storage", EC2, "Zone B", "Server 2"),
      card("policy", 1, 2, "config", "gear", "Scaling policy", "Stay near 50%", "Above: add servers", "Below: take some away"),
    ] }],
    links: [["visitors", "balancer"], ["balancer", "group"], ["balancer", "health", true], ["recipe", "group", true], ["group", "zoneA"], ["group", "zoneB"], ["zoneB", "watch", true], ["watch", "policy", true], ["policy", "group", true]],
  },
  "two-regions": {
    boxes: [
      { title: "Way in", about: "One name, two places", icon: "globe", tone: "other", cards: [
        card("visitors", 0, 0, "other", "user", "Clients", "Visitors"),
        card("dns", 0, 1, "entry", aws(NET, "Amazon-Route-53"), "Route 53", "shop.example.com", "Failover record"),
        card("health", 0, 2, "access", "bell", "Health check", "Is Ireland up?", "3 failures: switch"),
      ] },
      { title: "Ireland", about: "eu-west-1 · does the work", icon: "/aws-icons/Region_32.svg", tone: "storage", side: true, cards: [
        card("balancerA", 1, 0, "service", BALANCER, "Load balancer", "Takes all traffic"),
        card("appA", 1, 1, "workload", ECS, "ECS", "App", "6 tasks"),
        card("dbA", 1, 2, "storage", AURORA, "Aurora", "Main database", "Reads and writes"),
      ] },
      { title: "Frankfurt", about: "eu-central-1 · waits", icon: "/aws-icons/Region_32.svg", tone: "config", side: true, cards: [
        card("balancerB", 2, 0, "service", BALANCER, "Load balancer", "Ready"),
        card("appB", 2, 1, "workload", ECS, "ECS", "App", "1 task, grows when needed"),
        card("dbB", 2, 2, "storage", AURORA, "Aurora", "Copy", "About a second behind"),
      ] },
    ],
    links: [["visitors", "dns"], ["dns", "health", true], ["dns", "balancerA"], ["dns", "balancerB", true], ["balancerA", "appA"], ["appA", "dbA"], ["balancerB", "appB", true], ["appB", "dbB", true], ["dbA", "dbB"]],
  },
  "hub-and-spoke": {
    boxes: [{ title: "Hub and spoke", about: "Every network has one connection, to the middle, instead of one to each other", icon: TRANSIT, tone: "service", cards: [
      card("internet", 0, 0, "other", "globe", "Outside", "Internet"),
      card("office", 0, 1, "other", "/aws-icons/Corporate-data-center_32.svg", "Your building", "Office", "192.168.0.0/16"),
      card("line", 0, 2, "entry", aws(NET, "AWS-Direct-Connect"), "Direct Connect", "Private line", "VPN as a spare"),
      card("firewall", 1, 0, "access", aws(IAM, "AWS-Network-Firewall"), "Inspection VPC", "Firewall", "All that goes out"),
      card("hub", 1, 1, "service", TRANSIT, "Transit gateway", "The hub", "Route tables say who", "may talk to whom"),
      card("shared", 1, 2, "config", VPC, "Shared VPC", "DNS and tools", "10.0.0.0/16"),
      card("live", 2, 0, "workload", VPC, "VPC", "Production", "10.1.0.0/16"),
      card("test", 2, 1, "workload", VPC, "VPC", "Test", "10.2.0.0/16"),
      card("dev", 2, 2, "workload", VPC, "VPC", "Development", "10.3.0.0/16"),
    ] }],
    links: [["office", "line"], ["line", "hub"], ["hub", "firewall"], ["firewall", "internet"], ["hub", "shared"], ["hub", "live"], ["hub", "test"], ["hub", "dev"]],
  },
  "data-lake": {
    boxes: [{ title: "Data lake", about: "Keep everything cheaply first, decide later what to ask", icon: aws(ANALYTICS, "AWS-Lake-Formation"), tone: "storage", cards: [
      card("orders", 0, 0, "other", RDS, "Database", "Orders", "A copy every night"),
      card("clicks", 0, 1, "other", "chart", "Website", "Clicks", "All day long"),
      card("partners", 0, 2, "other", "file", "Partners", "CSV files", "Once a week"),
      card("raw", 1, 0, "storage", S3, "S3 · raw", "As it came in", "Never changed"),
      card("job", 1, 1, "workload", aws(ANALYTICS, "AWS-Glue"), "Glue", "Clean it", "Keeps a list of tables"),
      card("clean", 1, 2, "storage", S3, "S3 · clean", "Parquet files", "In folders by day"),
      card("ask", 2, 0, "entry", aws(ANALYTICS, "Amazon-Athena"), "Athena", "A quick question", "SQL on the files"),
      card("house", 2, 1, "entry", aws(ANALYTICS, "Amazon-Redshift"), "Redshift", "Reports", "The same ones every day"),
      card("learn", 2, 2, "entry", aws(ANALYTICS, "Amazon-SageMaker"), "SageMaker", "Predictions"),
    ] }],
    links: [["orders", "raw"], ["clicks", "raw"], ["partners", "raw"], ["raw", "job"], ["job", "clean"], ["clean", "ask"], ["clean", "house"], ["clean", "learn"]],
  },
  "streaming-data": {
    boxes: [{ title: "Streaming data", about: "Count and warn while it happens, and keep a copy for later", icon: aws(ANALYTICS, "Amazon-Kinesis"), tone: "config", cards: [
      card("app", 0, 0, "other", "user", "Sends events", "App and devices"),
      card("stream", 0, 1, "config", aws(ANALYTICS, "Amazon-Kinesis-Data-Streams"), "Kinesis stream", "events", "In order per device", "Kept for 24 hours"),
      card("batch", 0, 2, "config", aws(ANALYTICS, "Amazon-Data-Firehose"), "Data Firehose", "Collects", "A file every 5 minutes"),
      card("bad", 1, 0, "access", QUEUE, "SQS", "Not readable", "To look at later"),
      card("count", 1, 1, "workload", aws(ANALYTICS, "Amazon-Managed-Service-for-Apache-Flink"), "Flink", "Count per minute", "Waits for late events"),
      card("keep", 1, 2, "storage", S3, "S3", "All events"),
      card("live", 2, 0, "storage", DYNAMO, "DynamoDB", "Numbers of now", "Read by the dashboard"),
      card("warn", 2, 1, "access", TOPIC, "SNS", "Warning", "Over 90 degrees"),
      card("ask", 2, 2, "entry", aws(ANALYTICS, "Amazon-Athena"), "Athena", "Last month?"),
    ] }],
    links: [["app", "stream"], ["stream", "count"], ["stream", "batch"], ["batch", "keep"], ["keep", "ask"], ["count", "bad", true], ["count", "live"], ["count", "warn"]],
  },
  "backup-and-recovery": {
    boxes: [{ title: "Backup and recovery", about: "How much may you lose, and how long may it take?", icon: BACKUP, tone: "storage", cards: [
      card("db", 0, 0, "workload", RDS, "RDS", "Database", "Back to any minute"),
      card("disks", 0, 1, "workload", aws("Storage", "Amazon-Elastic-Block-Store"), "EBS", "Server disks"),
      card("shared", 0, 2, "workload", aws("Storage", "Amazon-EFS"), "EFS", "Shared files"),
      card("plan", 1, 0, "config", "file", "Backup plan", "Every night, 02:00", "Daily: 35 days", "Monthly: 1 year"),
      card("backup", 1, 1, "entry", BACKUP, "AWS Backup", "Makes the copies", "All in one list"),
      card("test", 1, 2, "access", "shield", "Every 3 months", "Put one back", "Untested is no backup"),
      card("near", 2, 0, "storage", S3, "Vault", "Same region", "Quick to put back"),
      card("far", 2, 1, "storage", S3, "Vault", "Other region", "If a region is down"),
      card("locked", 2, 2, "access", "key", "Locked vault", "Other account", "Nobody can delete it"),
    ] }],
    links: [["db", "backup"], ["disks", "backup"], ["shared", "backup"], ["plan", "backup", true], ["backup", "near"], ["backup", "far"], ["backup", "locked"], ["backup", "test", true]],
  },
  "build-and-release": {
    boxes: [{ title: "Build and release", about: "The same image goes all the way; nothing is built twice", icon: aws(BUILD, "AWS-CodePipeline"), tone: "workload", cards: [
      card("dev", 0, 0, "other", "user", "Developer", "Pushes a change"),
      card("repo", 0, 1, "other", "split", "Repository", "main", "After a review"),
      card("build", 0, 2, "workload", aws(BUILD, "AWS-CodeBuild"), "CodeBuild", "Build and test", "Red: it stops here"),
      card("check", 1, 0, "access", "shield", "Automatic", "Does it work?", "Sign in, order, pay"),
      card("staging", 1, 1, "service", ECS, "Test environment", "staging", "Looks like the real one"),
      card("image", 1, 2, "storage", REGISTRY, "ECR", "shop:4f2a91c", "Named after the change"),
      card("approve", 2, 0, "config", "user", "By hand", "Somebody says yes"),
      card("live", 2, 1, "workload", ECS, "The real one", "production", "A few servers at a time"),
      card("alarm", 2, 2, "access", WATCH, "CloudWatch", "More errors?", "Back to the last image"),
    ] }],
    links: [["dev", "repo"], ["repo", "build"], ["build", "image"], ["image", "staging"], ["staging", "check"], ["check", "approve"], ["approve", "live"], ["live", "alarm", true]],
  },
  "containers-ecs": {
    boxes: [{ title: "Containers on ECS", about: "You bring the image; Fargate brings the servers", icon: ECS, tone: "workload", cards: [
      card("visitors", 0, 0, "other", "user", "Clients", "Visitors"),
      card("balancer", 0, 1, "service", BALANCER, "Load balancer", "HTTPS 443", "Sends to healthy tasks"),
      card("cert", 0, 2, "access", aws(IAM, "AWS-Certificate-Manager"), "Certificate Manager", "Certificate", "Renews itself"),
      card("image", 1, 0, "storage", REGISTRY, "ECR", "shop:1.8"),
      card("service", 1, 1, "workload", ECS, "ECS service", "shop", "Keeps 3 tasks running"),
      card("secret", 1, 2, "access", aws(IAM, "AWS-Secrets-Manager"), "Secrets Manager", "Database password", "Not in the image"),
      card("tasks", 2, 0, "workload", aws("Containers", "AWS-Fargate"), "Fargate", "3 tasks", "0.5 CPU, 1 GB each"),
      card("db", 2, 1, "storage", RDS, "RDS", "PostgreSQL"),
      card("logs", 2, 2, "config", WATCH, "CloudWatch Logs", "/ecs/shop", "Kept for 30 days"),
    ] }],
    links: [["visitors", "balancer"], ["balancer", "cert", true], ["balancer", "service"], ["image", "service", true], ["secret", "service", true], ["service", "tasks"], ["tasks", "db"], ["service", "logs", true]],
  },
  "blue-green": {
    boxes: [{ title: "Blue/green release", about: "The new version runs beside the old one, so going back takes seconds", icon: aws(BUILD, "AWS-CodeDeploy"), tone: "storage", cards: [
      card("visitors", 0, 0, "other", "user", "Clients", "Visitors"),
      card("balancer", 0, 1, "service", BALANCER, "Load balancer", "Splits the traffic"),
      card("deploy", 0, 2, "config", aws(BUILD, "AWS-CodeDeploy"), "CodeDeploy", "Moves it over", "10%, wait, then 100%"),
      card("ninety", 1, 0, "entry", "split", "Target group", "Blue: 90%"),
      card("alarm", 1, 1, "access", WATCH, "CloudWatch", "Too many errors?", "All back to blue"),
      card("ten", 1, 2, "storage", "split", "Target group", "Green: 10%"),
      card("blue", 2, 0, "entry", ECS, "Version 1.7", "Blue", "Stays for an hour"),
      card("db", 2, 1, "config", RDS, "RDS", "One database", "Must suit both versions"),
      card("green", 2, 2, "storage", ECS, "Version 1.8", "Green", "Tested before anyone sees it"),
    ] }],
    links: [["visitors", "balancer"], ["deploy", "balancer"], ["balancer", "ninety"], ["balancer", "ten"], ["ninety", "blue"], ["ten", "green"], ["blue", "db"], ["green", "db"], ["ten", "alarm", true], ["alarm", "deploy", true]],
  },
  "logs-and-alerts": {
    boxes: [{ title: "Logs and alerts", about: "Know it before your users tell you", icon: WATCH, tone: "access", cards: [
      card("balancer", 0, 0, "service", BALANCER, "Load balancer", "Requests"),
      card("app", 0, 1, "workload", ECS, "App", "shop", "Writes JSON lines"),
      card("traces", 0, 2, "entry", aws(BUILD, "AWS-X-Ray"), "X-Ray", "Traces", "Where did the time go?"),
      card("logs", 1, 0, "storage", WATCH, "CloudWatch Logs", "What happened?", "Kept for 30 days"),
      card("numbers", 1, 1, "config", WATCH, "CloudWatch metrics", "How much, how fast?", "Traffic, errors, time"),
      card("alarm", 1, 2, "access", "bell", "Alarm", "Errors over 2%", "For 5 minutes"),
      card("board", 2, 0, "entry", aws(MANAGE, "Amazon-Managed-Grafana"), "Grafana", "Dashboard"),
      card("topic", 2, 1, "config", TOPIC, "SNS", "alerts"),
      card("person", 2, 2, "other", "user", "On call", "Somebody wakes up", "Has a list of first steps"),
    ] }],
    links: [["balancer", "numbers"], ["app", "logs"], ["app", "numbers"], ["app", "traces", true], ["logs", "board"], ["numbers", "board"], ["numbers", "alarm"], ["alarm", "topic"], ["topic", "person"]],
  },
  "static-website": {
    boxes: [{ title: "Static website", about: "Only files, close to every visitor, and no server at all", icon: aws(NET, "Amazon-CloudFront"), tone: "entry", cards: [
      card("dns", 0, 0, "entry", aws(NET, "Amazon-Route-53"), "Route 53", "www.example.com"),
      card("visitors", 0, 1, "other", "user", "Clients", "Visitors"),
      card("cert", 0, 2, "access", aws(IAM, "AWS-Certificate-Manager"), "Certificate Manager", "Certificate", "Must be in us-east-1"),
      card("guard", 1, 0, "access", aws(IAM, "AWS-WAF"), "WAF", "Keeps bots out"),
      card("cdn", 1, 1, "entry", aws(NET, "Amazon-CloudFront"), "CloudFront", "Copies nearby", "HTTPS only"),
      card("form", 1, 2, "workload", LAMBDA, "Lambda", "Contact form", "/api/contact"),
      card("build", 2, 0, "config", aws(BUILD, "AWS-CodeBuild"), "Every change", "Build the site", "Then clear the copies"),
      card("files", 2, 1, "storage", S3, "S3", "HTML, CSS, pictures", "Only CloudFront may read"),
      card("mail", 2, 2, "service", "mail", "Mail", "To your inbox"),
    ] }],
    links: [["visitors", "dns", true], ["visitors", "cdn"], ["cert", "cdn", true], ["cdn", "guard", true], ["cdn", "files"], ["cdn", "form"], ["form", "mail"], ["build", "files"]],
  },
  "who-may-do-what": {
    boxes: [{ title: "Who may do what?", about: "Nothing is allowed until a policy says so, and a “no” always wins", icon: aws(IAM, "AWS-Identity-and-Access-Management"), tone: "access", cards: [
      card("person", 0, 0, "other", "user", "Person", "Developer"),
      card("signin", 0, 1, "access", aws(IAM, "AWS-IAM-Identity-Center"), "Identity Center", "Sign in once", "With a second step"),
      card("app", 0, 2, "workload", EC2, "Program", "Shop server", "No keys on the disk"),
      card("limit", 1, 0, "access", aws(MANAGE, "AWS-Organizations"), "Limit for the account", "Only in Europe", "Holds for everybody"),
      card("devrole", 1, 1, "config", ROLE, "Role", "developer", "Lent for 8 hours"),
      card("approle", 1, 2, "config", ROLE, "Role", "shop-server", "New keys by itself"),
      card("read", 2, 0, "storage", "file", "Policy", "Read the logs", "Not change them"),
      card("trail", 2, 1, "entry", aws(MANAGE, "AWS-CloudTrail"), "CloudTrail", "Who did what, when?"),
      card("orders", 2, 2, "storage", "file", "Policy", "Read, write orders", "This one table only"),
    ] }],
    links: [["person", "signin"], ["signin", "devrole"], ["app", "approle"], ["limit", "devrole", true], ["devrole", "read"], ["approle", "orders"], ["devrole", "trail", true], ["approle", "trail", true]],
  },
  "many-accounts": {
    boxes: [{ title: "Several accounts", about: "A mistake in one cannot reach the others, and each has its own bill", icon: aws(MANAGE, "AWS-Organizations"), tone: "config", cards: [
      card("signin", 0, 0, "access", aws(IAM, "AWS-IAM-Identity-Center"), "Identity Center", "One sign-in for all"),
      card("top", 0, 1, "config", aws(MANAGE, "AWS-Organizations"), "Management account", "Organization", "Nothing runs in here"),
      card("bill", 0, 2, "entry", aws("Cloud-Financial-Management", "AWS-Budgets"), "Budgets", "One bill", "Mail at 80%"),
      card("security", 1, 0, "access", "shield", "Group", "Security", "Few people get in"),
      card("work", 1, 1, "workload", "gear", "Group", "Workloads"),
      card("play", 1, 2, "other", "spark", "Group", "Sandbox", "Emptied every month"),
      card("logs", 2, 0, "access", ACCOUNT, "Account", "Logs of all", "Nobody can change them"),
      card("live", 2, 1, "workload", ACCOUNT, "Account", "Shop, production"),
      card("test", 2, 2, "workload", ACCOUNT, "Account", "Shop, test"),
    ] }],
    links: [["top", "signin", true], ["top", "bill", true], ["top", "security"], ["top", "work"], ["top", "play"], ["security", "logs"], ["work", "live"], ["work", "test"]],
  },
};
