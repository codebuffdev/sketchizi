const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** What a Compose service most likely is, from its name, image and build folder: picks its icon. */
export function composeServiceType(name, service) {
  const label = String(name || "").toLowerCase();
  const image = String(service?.image || "").toLowerCase();
  const build = typeof service?.build === "string" ? service.build.toLowerCase() : isRecord(service?.build) ? String(service.build.context || "").toLowerCase() : "";
  const value = label + " " + image + " " + build;
  if (/database|postgres|mysql|mariadb|mongo|redis|memcached|cockroach|clickhouse|dynamodb/.test(value)) return "database";
  if (/web|frontend|front-end|nginx|apache|httpd|caddy|traefik|proxy|gateway|ingress/.test(value)) return "web";
  if (/worker|queue|consumer|scheduler|cron|celery|sidekiq|job/.test(value)) return "worker";
  if (/api|backend|back-end|server|service|app|node|spring|django|flask|rails|express/.test(value)) return "server";
  if (/volume|storage|s3|minio|file/.test(value)) return "storage";
  return "container";
}
