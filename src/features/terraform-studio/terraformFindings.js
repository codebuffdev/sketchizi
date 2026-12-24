// What is worth a second look in a Terraform project. Only what the text itself shows; a value Terraform works out is not judged.
import { valueOf } from "./hcl.js";
import { listOf } from "../diagram-tour/tourWords.js";

const SENSITIVE_PORTS = [[22, "SSH"], [3389, "Remote Desktop"], [3306, "MySQL"], [5432, "PostgreSQL"], [1433, "SQL Server"], [27017, "MongoDB"], [6379, "Redis"], [9200, "Elasticsearch"]];
const SECRET_NAME = /(?:^|_|\.)(?:password|passwd|secret|secret_key|access_key|api_key|private_key|token|connection_string)$/i;
const DATABASES = new Set(["aws_db_instance", "aws_rds_cluster", "aws_docdb_cluster", "aws_redshift_cluster"]);
const WORLD = new Set(["0.0.0.0/0", "::/0", "*", "Internet", "Any"]);

/** `[{ id, severity, message, remediation, resource, line }]`, the worst first. `resource` is an address such as aws_lb.web. */
export function checkTerraform(project) {
  const findings = [];
  const add = (severity, message, remediation, resource, line) => findings.push({ id: `tf:${findings.length}`, severity, message, remediation, resource, line });
  const { nodes, value } = project;
  project.errors.forEach(({ line, message }) => add("error", message, "", `Line ${line + 1}`, line));
  project.duplicates.forEach(({ id, line }) => add("error", "Declared twice", "Terraform stops at the second one. Rename or remove it.", id, line));

  const exposed = (from, to) => SENSITIVE_PORTS.filter(([port]) => port >= from && port <= to).map(([port, name]) => `${name} (${port})`);
  const openTo = (id, line, from, to) => {
    const names = from === 0 && to >= 65535 ? ["every port"] : exposed(from, to);
    if (names.length) add("warning", `Lets the whole internet in on ${listOf(names, 3)}`, "Allow only the addresses that need it, or another security group.", id, line);
  };
  project.rules.filter((rule) => rule.open && rule.ports).forEach((rule) => openTo(rule.group, rule.line, ...rule.ports));

  nodes.forEach((node) => {
    if (node.mode === "data" || node.off) return;
    if (node.type === "google_compute_firewall" && [value(node, "source_ranges")].flat().some((range) => WORLD.has(range))) {
      [value(node, "allow.ports")].flat().filter(Boolean).forEach((entry) => { const [from, to = from] = String(entry).split("-").map(Number); openTo(node.id, node.line, from, to); });
    }
    if (/^azurerm_network_security_(?:rule|group)$/.test(node.type)) {
      const prefix = node.type.endsWith("group") ? "security_rule." : "";
      const port = String(value(node, `${prefix}destination_port_range`) ?? "");
      if (value(node, `${prefix}access`) === "Allow" && value(node, `${prefix}direction`) === "Inbound" && WORLD.has(value(node, `${prefix}source_address_prefix`)) && port) {
        const [from, to = from] = port === "*" ? [0, 65535] : port.split("-").map(Number);
        openTo(node.id, node.line, from, to);
      }
    }
    if (value(node, "publicly_accessible") === true) add("warning", "Database with a public address", "Set publicly_accessible = false and reach it from inside the network.", node.id, node.line);
    if (DATABASES.has(node.type) && !node.attributes.some(({ path }) => /^(?:storage_)?encrypted$|^snapshot_identifier$|^replicate_source_db$/.test(path))) add("warning", "Storage is not encrypted", `Add ${node.type === "aws_redshift_cluster" ? "encrypted" : "storage_encrypted"} = true. It cannot be switched on later without making the database again.`, node.id, node.line);
    if (["public-read", "public-read-write"].includes(value(node, "acl"))) add("warning", "Files in this bucket are public", "Remove the acl, and share files through CloudFront or signed links.", node.id, node.line);
    node.attributes.forEach(({ path, text, line }) => {
      if (!SECRET_NAME.test(path) || node.mode !== "resource") return;
      const written = valueOf(text); // without variables: only what stands in the text itself
      if (typeof written === "string" && written.length > 3) add("warning", "A password or key is written in the file", "Everyone who can read the code can read it. Use a sensitive variable or a secret store.", node.id, line);
    });
    if (/^aws_iam_/.test(node.type) || node.type === "aws_iam_policy_document") {
      const all = node.attributes.map(({ text }) => text).join("\n");
      if (/"?Action"?\s*[=:]\s*\[?\s*"\*"/.test(all) && /"?Resource"?\s*[=:]\s*\[?\s*"\*"/.test(all)) add("warning", "Allows everything on everything", "Name the actions and the resources that are needed.", node.id, node.line);
    }
  });
  nodes.forEach((node) => {
    if (node.type !== "aws_iam_policy_document") return;
    const actions = [value(node, "statement.actions")].flat();
    if (actions.includes("*") && [value(node, "statement.resources")].flat().includes("*")) add("warning", "Allows everything on everything", "Name the actions and the resources that are needed.", node.id, node.line);
  });

  project.missing.forEach(({ id, line }) => add("info", "Refers to something that is not in this text", "Import the file it is declared in too, so that the diagram can show it.", id, line));
  if (project.undeclared.length) add("info", `Uses ${listOf(project.undeclared.map((name) => `var.${name}`), 3)} without the variable block`, "Import variables.tf as well to see these values.", "", 0);
  project.variables.filter((variable) => !variable.used).forEach((variable) => add("info", "Variable that nothing uses", "Remove it, or import the file that uses it.", `var.${variable.name}`, variable.line));
  project.off.forEach((node) => add("info", "Switched off, so it is not in the diagram", "It has count = 0 or create = false.", node.id, node.line));
  const order = { error: 0, warning: 1, info: 2 };
  return findings.sort((a, b) => order[a.severity] - order[b.severity] || a.line - b.line);
}
