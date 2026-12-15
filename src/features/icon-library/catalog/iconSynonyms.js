// Small, hand-maintained synonym groups for icon search. Searching any word of a group also finds icons named with
// the others ("database" finds "RDS", "Aurora", "PostgreSQL"...). Synonym hits rank below direct name and alias
// matches. Keep groups specific: a broad group makes every search noisy.
// Pure (no DOM, no React).

export const SYNONYM_GROUPS = Object.freeze([
  ["database", "db", "sql", "rds", "aurora", "postgres", "postgresql", "mysql", "mariadb", "oracle", "dynamodb", "nosql", "mongodb", "datastore"],
  ["storage", "bucket", "s3", "blob", "object storage", "disk", "volume", "ebs", "efs"],
  ["queue", "sqs", "kafka", "rabbitmq", "mq", "message broker", "pubsub", "sns", "event bus", "eventbridge"],
  ["cache", "redis", "memcached", "elasticache"],
  ["function", "lambda", "serverless", "faas", "cloud function"],
  ["server", "vm", "virtual machine", "instance", "ec2", "compute", "host"],
  ["container", "docker", "pod", "ecs", "fargate"],
  ["kubernetes", "k8s", "eks", "aks", "gke", "cluster"],
  ["load balancer", "lb", "elb", "alb", "nlb", "balancer"],
  ["network", "vpc", "subnet", "router", "switch", "gateway"],
  ["user", "person", "people", "account", "avatar", "customer"],
  ["security", "lock", "shield", "iam", "firewall", "waf", "auth", "authentication"],
  ["monitoring", "metrics", "cloudwatch", "observability", "logs", "logging", "dashboard"],
  ["cdn", "cloudfront", "edge", "content delivery"],
  ["dns", "route 53", "route53", "domain"],
  ["api", "api gateway", "endpoint", "rest", "graphql"],
  ["mobile", "phone", "smartphone", "device"],
  ["browser", "web", "website", "client"],
  ["machine learning", "ml", "ai", "artificial intelligence", "sagemaker", "model"],
  ["analytics", "warehouse", "redshift", "athena", "bigquery", "data lake"],
  ["email", "mail", "ses", "smtp"],
  ["notification", "alert", "bell", "sns"],
  ["git", "github", "gitlab", "repository", "repo", "source control"],
  ["ci", "cd", "pipeline", "build", "deploy", "codepipeline", "jenkins"],
]);

const normalize = (value) => String(value || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

const LOOKUP = (() => {
  const map = new Map();
  for (const group of SYNONYM_GROUPS) {
    const terms = group.map(normalize);
    for (const term of terms) {
      const others = map.get(term) || new Set();
      for (const other of terms) if (other !== term) others.add(other);
      map.set(term, others);
    }
  }
  return map;
})();

/** Other terms that mean the same thing as the (normalized) query, or []. */
export function synonymsFor(query) {
  const set = LOOKUP.get(normalize(query));
  return set ? [...set] : [];
}
