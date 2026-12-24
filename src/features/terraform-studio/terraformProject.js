// What a Terraform project builds: its resources, the networks they stand in, and what talks to what. Read from the text
// alone, so values only Terraform knows are left out rather than guessed. No DOM.
import { namesIn, parseHcl, valueOf } from "./hcl.js";
import { NETWORKS, ROLES, SUBNETS, describeType, isAside, isPlace, isReversed, moduleRole, moduleType, providerOf } from "./terraformTypes.js";

const plural = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;
const isText = (value) => typeof value === "string" && value.trim() !== "";
const isNumber = (value) => typeof value === "number" || (isText(value) && /^\d+$/.test(value));
const OPEN = new Set(["0.0.0.0/0", "::/0", "*", "Internet", "Any"]);

/** All attributes of a block as `[{ path, text, line }]`: "ingress.from_port". A dynamic block counts as the block it makes. */
function flatten(block, prefix = "") {
  const own = block.attributes.map((attribute) => ({ path: prefix + attribute.name, text: attribute.text, line: attribute.line }));
  return own.concat(block.blocks.flatMap((inner) => {
    if (inner.type === "dynamic") return [...inner.attributes.map((attribute) => ({ path: `${prefix}for_each`, text: attribute.text, line: attribute.line })), ...inner.blocks.flatMap((content) => flatten(content, `${prefix}${inner.labels[0] || "block"}.`))];
    return flatten(inner, `${prefix}${inner.type}.`);
  }));
}
const blocksIn = (block, type) => block.blocks.flatMap((inner) => (inner.type === type ? [inner] : inner.type === "dynamic" && inner.labels[0] === type ? inner.blocks.filter((content) => content.type === "content") : []));

/**
 * `{ nodes, cards, networks, links, rules, variables, providers, missing, errors, dialect }`.
 * A node: `{ id, mode, type, name, line, label, icon, role, fold, attributes, refs, many, network, subnets, groups, facts }`.
 * A link: `{ from, to, kind, via, line }`: kind "traffic", or "access" for what a role allows; via the folded nodes it goes through.
 */
export function parseTerraform(source) {
  const { blocks, errors } = parseHcl(source);
  const nodes = new Map();
  const variables = new Map();
  const locals = new Map();
  const providers = [];
  const duplicates = [];
  const add = (mode, type, name, block) => {
    const id = mode === "module" ? `module.${name}` : `${mode === "data" ? "data." : ""}${type}.${name}`;
    if (nodes.has(id)) { duplicates.push({ id, line: block.line }); return; }
    nodes.set(id, { id, mode, type, name, line: block.line, block, attributes: flatten(block) });
  };
  for (const block of blocks) {
    const [first = "", second = ""] = block.labels;
    if (block.type === "resource" && second) add("resource", first, second, block);
    else if (block.type === "data" && second) add("data", first, second, block);
    else if (block.type === "module" && first) add("module", "module", first, block);
    else if (block.type === "variable" && first) variables.set(first, { name: first, line: block.line, text: block.attributes.find((attribute) => attribute.name === "default")?.text, block });
    else if (block.type === "locals") block.attributes.forEach((attribute) => locals.set(attribute.name, attribute));
    else if (block.type === "provider" && first) providers.push({ id: providerOf(first), block, line: block.line });
  }

  const busy = new Set();
  const lookup = ([root, name, ...rest]) => {
    const text = rest.length ? undefined : root === "var" ? variables.get(name)?.text : root === "local" ? locals.get(name)?.text : undefined;
    const key = `${root}.${name}`;
    if (text === undefined || busy.has(key)) return undefined;
    busy.add(key);
    const value = valueOf(text, lookup);
    busy.delete(key);
    return value;
  };
  const valueIn = (attributes, ...paths) => {
    for (const path of paths) {
      const found = attributes.find((attribute) => attribute.path === path);
      const value = found && valueOf(found.text, lookup);
      if (value !== undefined && value !== null) return value;
    }
    return undefined;
  };

  // What each attribute refers to; a local stands for everything it refers to itself.
  const missing = new Map();
  const usedVariables = new Set();
  const types = new Set([...nodes.values()].map((node) => node.type));
  const targets = (text, line, seen = new Set()) => namesIn(text).flatMap((name) => {
    const [root, second, ...rest] = name;
    if (root === "var") { usedVariables.add(second); return []; }
    if (root === "local") {
      if (seen.has(second) || !locals.has(second)) return [];
      return targets(locals.get(second).text, line, new Set([...seen, second]));
    }
    const id = root === "data" ? `data.${second}.${rest[0]}` : `${root}.${second}`;
    if (nodes.has(id)) return [{ to: id, attribute: (root === "data" ? rest[1] : rest[0]) || "" }];
    const known = root === "module" || root === "data" || types.has(root) || /^(?:aws|azurerm|google)_/.test(root);
    if (known && second && !(root === "data" && !rest[0])) missing.set(id, missing.get(id) ?? line);
    return [];
  });
  nodes.forEach((node) => {
    node.source = node.mode === "module" ? String(valueIn(node.attributes, "source") ?? "") : "";
    const stands = node.mode === "module" ? moduleType(node.source) : node.type;
    const about = describeType(stands || "module");
    Object.assign(node, { kind: stands || node.type, role: stands ? about.role : moduleRole(`${node.name} ${node.source.replace(/\?.*$/, "").split("/").pop()}`), icon: about.icon, fold: about.fold, label: stands ? about.label : "Module" });
    // What is only looked up is not built here; it still says where something stands, or what a role allows.
    if (node.mode === "data" && !node.fold) node.fold = "connector";
    if (node.mode === "module" && (node.fold === "rights" || node.fold === "settings")) node.fold = "";
    node.refs = node.attributes.flatMap(({ path, text, line }) => targets(text, line).filter((ref) => ref.to !== node.id).map((ref) => ({ ...ref, path, line })));
    node.many = node.attributes.some(({ path }) => path === "for_each") ? "several" : valueIn(node.attributes, "count");
  });
  blocks.filter((block) => ["output", "provider", "locals"].includes(block.type)).forEach((block) => flatten(block).forEach(({ text, line }) => targets(text, line)));
  // A module of your own that hands out a network or its subnets is that network.
  nodes.forEach((node) => node.refs.forEach((ref) => {
    const target = nodes.get(ref.to);
    if (target.kind === "module" && /^(?:vpc|vnet|network|virtual_network)(?:_id|_name|_self_link)?$|subnet/.test(ref.attribute)) Object.assign(target, { kind: "aws_vpc", label: "Network", fold: "place" });
  }));
  // Switched off in the text itself: Terraform builds nothing for these.
  const off = [...nodes.values()].filter((node) => node.many === 0 || (node.mode === "module" && valueIn(node.attributes, "create") === false));
  off.forEach((node) => { node.fold = "settings"; node.off = true; });
  const all = [...nodes.values()];
  // A DNS record is the entry itself when its zone is not part of the project.
  all.forEach((node) => {
    if (node.mode === "resource" && node.type === "aws_route53_record" && !node.refs.some((ref) => ref.path === "zone_id" && nodes.get(ref.to).type === "aws_route53_zone" && nodes.get(ref.to).mode === "resource")
      && node.refs.some((ref) => /^alias\.|^records$/.test(ref.path) && !["settings"].includes(nodes.get(ref.to).fold))) node.fold = "";
  });
  const cards = all.filter((node) => !node.fold);

  /** Where something stands: the network, subnets and security groups it can be traced to. */
  const place = (node) => {
    const found = { network: "", subnets: new Set(), groups: new Set(), tiers: new Set() };
    const seen = new Set([node.id]);
    const queue = [node];
    const mounts = all.filter((other) => other.type === "aws_efs_mount_target" && other.refs.some((ref) => ref.to === node.id));
    queue.push(...mounts);
    while (queue.length) {
      const current = queue.shift();
      for (const ref of current.refs) {
        const target = nodes.get(ref.to);
        if (seen.has(target.id) && !(target.kind in NETWORKS)) continue;
        seen.add(target.id);
        if (target.kind in NETWORKS) { found.network ||= target.id; if (target.mode === "module" && /subnet/.test(ref.attribute)) found.tiers.add(ref.attribute.split("_")[0]); continue; }
        if (target.fold === "group") { if (current.fold !== "group") found.groups.add(target.id); else continue; }
        if (SUBNETS.has(target.type)) found.subnets.add(target.id);
        if (["place", "group", "settings", "connector"].includes(target.fold)) queue.push(target);
      }
    }
    return found;
  };
  const isPublic = (id) => { const subnet = nodes.get(id); return valueIn(subnet.attributes, "map_public_ip_on_launch") === true || /public|dmz/i.test(subnet.name); };
  const isPrivate = (id) => /private|internal|intra|data|db|app/i.test(nodes.get(id).name);
  cards.forEach((node) => {
    const { network, subnets, groups, tiers } = place(node);
    Object.assign(node, { network, subnets: [...subnets], groups: [...groups] });
    const known = subnets.size ? [...subnets].every(isPublic) ? "public" : ![...subnets].some(isPublic) && [...subnets].every(isPrivate) ? "private" : "" : tiers.size === 1 ? [...tiers][0] : "";
    node.tier = ["public", "private", "intra", "database"].includes(known) ? (known === "public" ? "public" : "private") : "";
  });

  // Who may reach whom, from the security groups.
  const rules = [];
  const ports = (from, to) => (isNumber(from) && isNumber(to) ? [Number(from), Number(to)] : null);
  const rule = (group, attributes, line, prefix = "") => {
    const lists = ["cidr_blocks", "ipv6_cidr_blocks", "cidr_ipv4", "cidr_ipv6"].map((name) => valueIn(attributes, prefix + name));
    const all_ = String(valueIn(attributes, `${prefix}protocol`, `${prefix}ip_protocol`)) === "-1";
    rules.push({
      group, line, ports: all_ ? [0, 65535] : ports(valueIn(attributes, `${prefix}from_port`), valueIn(attributes, `${prefix}to_port`)), open: lists.flat().some((value) => OPEN.has(value)),
      from: attributes.filter(({ path }) => /(?:^|\.)(?:security_groups|source_security_group_id|referenced_security_group_id)$/.test(path)).flatMap(({ text }) => targets(text, line)).map((ref) => ref.to).filter((id) => nodes.get(id).fold === "group" && id !== group),
    });
  };
  all.forEach((node) => {
    if (node.fold === "group" && node.mode === "resource") blocksIn(node.block, "ingress").forEach((block) => rule(node.id, flatten(block), block.line));
    if (node.type === "aws_vpc_security_group_ingress_rule" || (node.type === "aws_security_group_rule" && valueIn(node.attributes, "type") === "ingress")) {
      const group = node.refs.find((ref) => ref.path === "security_group_id")?.to;
      if (group) rule(group, node.attributes, node.line);
    }
  });

  // Arrows: from a card along the references, through what is folded, to the next card.
  const flow = new Map(all.map((node) => [node.id, []]));
  all.forEach((node) => node.refs.forEach((ref) => {
    const target = nodes.get(ref.to);
    if (isPlace(node.kind) || isPlace(target.kind) || node.fold === "settings" || target.fold === "settings" || node.fold === "group" || target.fold === "group") return;
    const reversed = isReversed(node.type, ref.path) || (target.mode === "module" && /target_group/.test(ref.attribute));
    if ((isAside(ref.path) || /security_group|subnet|vpc/.test(ref.attribute)) && !reversed) return;
    if (reversed) flow.get(ref.to).push({ to: node.id, line: ref.line }); else flow.get(node.id).push({ to: ref.to, line: ref.line });
  }));
  const links = new Map();
  const link = (from, to, kind, via, line) => {
    const key = `${from}>${to}`;
    if (from === to || (links.has(key) && !(links.get(key).kind === "access" && kind === "traffic"))) return;
    links.set(key, { from, to, kind, via, line });
  };
  cards.forEach((card) => {
    const seen = new Set([card.id]);
    const queue = [{ id: card.id, via: [], line: card.line }];
    while (queue.length) {
      const { id, via, line } = queue.shift();
      for (const next of flow.get(id)) {
        if (seen.has(next.to)) continue;
        const target = nodes.get(next.to);
        if (!target.fold) {
          const rights = via.some((step) => nodes.get(step).fold === "rights");
          link(card.id, target.id, rights || target.role === "support" || target.type === "aws_ecr_repository" ? "access" : "traffic", via, via.length ? line : next.line);
          if (!rights) seen.add(target.id);
          continue;
        }
        seen.add(target.id);
        queue.push({ id: target.id, via: [...via, target.id], line: via.length ? line : next.line });
      }
    }
  });
  rules.forEach(({ group, from, line }) => from.forEach((source_) => {
    cards.filter((card) => card.groups.includes(source_)).forEach((sender) => cards.filter((card) => card.groups.includes(group)).forEach((receiver) => {
      if (links.get(`${sender.id}>${receiver.id}`)?.kind === "traffic" || links.has(`${receiver.id}>${sender.id}`)) return;
      link(sender.id, receiver.id, "traffic", [group], line);
    }));
  }));

  // A service that names its load balancer, and the balancer that names the service, are one arrow: along the traffic.
  links.forEach((item, key) => {
    const back = links.get(`${item.to}>${item.from}`);
    if (back && ROLES[nodes.get(item.from).role].column > ROLES[nodes.get(item.to).role].column) links.delete(key);
  });

  const openPorts = (card) => [...new Set(rules.filter((item) => item.open && item.ports && card.groups.includes(item.group)).map(({ ports: [from, to] }) => (from === 0 && to >= 65535 ? "all ports" : from === to ? String(from) : `${from}–${to}`)))];
  cards.forEach((card) => {
    card.open = openPorts(card);
    card.facts = factsOf(card, (...paths) => valueIn(card.attributes, ...paths), all);
    // "this" and "main" say nothing; the name it gets in the cloud often does.
    const given = /^(?:this|main|default|example|primary)$/i.test(card.name) ? valueIn(card.attributes, "name", "bucket", "function_name", "identifier", "cluster_identifier", "display_name") : "";
    card.title = isText(given) ? given : card.name;
  });

  const networks = all.filter((node) => node.kind in NETWORKS && !node.off && (node.mode !== "data" || cards.some((card) => card.network === node.id))).map((node) => {
    const mine = (type) => all.filter((other) => type.test(other.type) && other.mode === "resource" && (other.refs.some((ref) => ref.to === node.id) || other.refs.some((ref) => SUBNETS.has(nodes.get(ref.to).type) && nodes.get(ref.to).refs.some((inner) => inner.to === node.id))));
    const range = valueIn(node.attributes, "cidr_block", "cidr", "address_space");
    const subnets = mine(/^(?:aws_subnet|azurerm_subnet|google_compute_subnetwork)$/);
    const amount = subnets.reduce((sum, subnet) => sum + (isNumber(subnet.many) ? Number(subnet.many) : 1), 0);
    const nat = mine(/_nat(?:_gateway)?$/).length > 0 || valueIn(node.attributes, "enable_nat_gateway") === true;
    return {
      id: node.id, name: node.name, label: node.label, line: node.line, outside: node.mode === "data",
      facts: [Array.isArray(range) ? range.filter(isText).join(", ") : isText(range) ? range : "", subnets.some((subnet) => subnet.many === "several") ? "several subnets" : amount ? plural(amount, "subnet") : "", mine(/^aws_internet_gateway$/).length ? "internet gateway" : "", nat ? "NAT gateway" : ""].filter(Boolean),
    };
  });
  const region = (id) => { const own = providers.find((provider) => provider.id === id); return own ? valueIn(flatten(own.block), "region") : undefined; };
  // The clouds it builds on; what else is used only when there is no cloud.
  const seenProviders = [...new Set([...providers.map((provider) => provider.id), ...all.filter((node) => node.kind !== "module").map((node) => providerOf(node.kind))])];
  const clouds = seenProviders.filter((id) => ["aws", "azurerm", "google"].includes(id));
  return {
    nodes, cards, networks, links: [...links.values()], rules, errors, duplicates, off,
    providers: (clouds.length ? clouds : seenProviders.slice(0, 1)).map((id) => ({ id, region: isText(region(id)) ? region(id) : "" })),
    missing: [...missing].map(([id, line]) => ({ id, line })),
    variables: [...variables.values()].map(({ name, line }) => ({ name, line, used: usedVariables.has(name) })),
    undeclared: [...usedVariables].filter((name) => !variables.has(name)),
    /** The value of an attribute of a node, undefined when only Terraform knows it. */
    value: (node, ...paths) => valueIn(node.attributes, ...paths),
  };
}

const range = (from, to) => (isNumber(from) && isNumber(to) ? (Number(from) === Number(to) ? String(from) : `${from}–${to}`) : "");
const SIZE = ["instance_type", "instance_class", "node_type", "vm_size", "size", "machine_type", "sku_name", "sku", "tier"];

/** Up to three short facts for a card. */
function factsOf(card, value, all) {
  const text = (...paths) => { const found = value(...paths); return Array.isArray(found) ? found.filter(isText).slice(0, 2).join(", ") : isText(found) || typeof found === "number" ? String(found) : ""; };
  const facts = [];
  switch (card.kind) {
    case "aws_lb": case "aws_alb": case "aws_elb":
      facts.push([text("load_balancer_type") === "network" ? "Network" : card.kind === "aws_elb" ? "Classic" : "Application", value("internal") === true ? "internal" : card.mode === "resource" ? "public" : ""].filter(Boolean).join(", "));
      break;
    case "aws_lambda_function": facts.push(text("runtime") || (text("package_type") === "Image" ? "Container image" : ""), text("memory_size") && `${text("memory_size")} MB`); break;
    case "aws_eks_cluster": facts.push(text("version") && `Kubernetes ${text("version")}`); break;
    case "aws_ecs_service": facts.push([text("desired_count") && plural(Number(text("desired_count")), "task"), /fargate/i.test(text("launch_type", "capacity_provider_strategy.capacity_provider")) ? "Fargate" : ""].filter(Boolean).join(" on ")); break;
    case "aws_autoscaling_group": facts.push(range(value("min_size"), value("max_size")) && `${range(value("min_size"), value("max_size"))} servers`); break;
    case "aws_eks_node_group": facts.push(range(value("scaling_config.min_size"), value("scaling_config.max_size")) && `${range(value("scaling_config.min_size"), value("scaling_config.max_size"))} servers`, text("instance_types")); break;
    case "aws_db_instance": case "aws_rds_cluster": case "aws_elasticache_cluster": case "aws_elasticache_replication_group": case "aws_docdb_cluster": {
      facts.push([text("engine") || (/elasticache/.test(card.kind) ? "" : ""), text("engine_version")].filter(Boolean).join(" "));
      const instances = all.filter((other) => /_cluster_instance$/.test(other.type) && other.refs.some((ref) => ref.to === card.id));
      if (instances.length) facts.push(plural(instances.reduce((sum, other) => sum + (isNumber(other.many) ? Number(other.many) : 1), 0), "instance"));
      if (value("multi_az") === true) facts.push("in two zones");
      break;
    }
    case "aws_dynamodb_table": facts.push(text("hash_key") && `Key: ${text("hash_key")}`); break;
    case "aws_cloudwatch_event_rule": case "aws_scheduler_schedule": case "google_cloud_scheduler_job": facts.push(text("schedule_expression", "schedule")); break;
    case "aws_cloudfront_distribution": facts.push(text("aliases")); break;
    case "aws_route53_zone": case "aws_route53_record": case "azurerm_dns_zone": facts.push(text("name")); break;
    case "google_dns_managed_zone": facts.push(text("dns_name")); break;
    case "aws_s3_bucket": facts.push(text("bucket")); break;
    case "google_sql_database_instance": facts.push(text("database_version"), text("settings.tier")); break;
    case "azurerm_kubernetes_cluster": facts.push(text("default_node_pool.node_count") && plural(Number(text("default_node_pool.node_count")), "node"), text("default_node_pool.vm_size")); break;
    case "module": facts.push(card.source.replace(/^git::|^https?:\/\/|\?.*$/g, "")); break;
    default:
  }
  if (card.mode === "resource") facts.push(text(...SIZE));
  if (card.mode === "module" && card.kind !== "module") facts.push("Module");
  if (card.open.length && card.tier !== "private" && !/lb$/.test(card.kind)) facts.push(`Open: ${card.open.join(", ")}`);
  else if (card.tier) facts.push(card.tier === "public" ? "Public subnet" : "Private subnet");
  return [...new Set(facts.filter(Boolean))].slice(0, 3);
}
