import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { parseHcl, tokenizeHcl } from "../src/features/terraform-studio/hcl.js";
import { buildTerraformScene, terraformIcon } from "../src/features/terraform-studio/terraformDiagramScene.js";
import { joinTerraformFiles } from "../src/features/terraform-studio/terraformFiles.js";
import { checkTerraform } from "../src/features/terraform-studio/terraformFindings.js";
import { parseTerraform } from "../src/features/terraform-studio/terraformProject.js";
import { TERRAFORM_STARTER } from "../src/features/terraform-studio/terraformStarter.js";
import { describeType } from "../src/features/terraform-studio/terraformTypes.js";
import { describeTerraformLink } from "../src/features/terraform-studio/terraformWords.js";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const shop = parseTerraform(TERRAFORM_STARTER);
const arrowsOf = (project, kind = "") => project.links.filter((link) => !kind || link.kind === kind).map(({ from, to }) => `${from} > ${to}`).sort();
const messages = (text) => checkTerraform(parseTerraform(text)).map((finding) => `${finding.severity} ${finding.resource}: ${finding.message}`);
const card = (project, id) => project.cards.find((item) => item.id === id);

/** No card lies on another, every box holds its cards, and no arrow runs through a card. */
function assertReadable(scene) {
  const { skeleton, ties, icons } = scene;
  const inside = ([x, y], rect) => x > rect.x + 1 && x < rect.x + rect.width - 1 && y > rect.y + 1 && y < rect.y + rect.height - 1;
  const cards = skeleton.filter((element) => element.type === "rectangle" && element.id);
  const boxes = skeleton.filter((element) => element.type === "rectangle" && !element.id);
  cards.forEach((a, i) => {
    cards.slice(i + 1).forEach((b) => assert.ok(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${a.id} on ${b.id}`));
    assert.equal(boxes.filter((box) => a.x >= box.x && a.y >= box.y && a.x + a.width <= box.x + box.width && a.y + a.height <= box.y + box.height).length, 1);
  });
  skeleton.filter((element) => element.type === "arrow").forEach((arrow) => {
    const points = arrow.points.map(([x, y]) => [arrow.x + x, arrow.y + y]);
    points.slice(1).forEach((end, i) => { for (let t = 0; t <= 1; t += 0.02) assert.ok(!cards.some((rect) => inside([points[i][0] + (end[0] - points[i][0]) * t, points[i][1] + (end[1] - points[i][1]) * t], rect)), `${arrow.id} runs through a card`); });
  });
  const ids = new Set(skeleton.map((element) => element.id).filter(Boolean));
  ties.forEach((tie) => assert.ok(ids.has(tie.id) && ids.has(tie.from) && ids.has(tie.to)));
  const files = new Set(icons.map((icon) => icon.fileId));
  skeleton.filter((element) => element.type === "image").forEach((element) => assert.ok(files.has(element.fileId)));
  const tour = skeleton.find((element) => element.customData.tour)?.customData.tour || [];
  tour.forEach((step) => { assert.ok(step.text && step.title); step.show.forEach((id) => assert.ok(ids.has(id))); step.links.forEach(([from, to]) => assert.ok(ties.some((tie) => tie.from === from && tie.to === to))); });
  return tour;
}

test("the text is read: templates, heredocs, comments, dynamic blocks and mistakes", () => {
  const { blocks, errors } = parseHcl(`# note { \n/* { */ resource "aws_s3_bucket" "a" { // here\n bucket = "x-\${var.a == "}" ? "{" : local.b}"\n policy = <<-EOT\n  { "a": "}" }\n  EOT\n tags = { a = 1, "b" = [1, 2] }\n lifecycle { prevent_destroy = true }\n}\nlocals { one = 1 }`);
  assert.deepEqual(errors, []);
  assert.deepEqual(blocks.map((block) => block.type), ["resource", "locals"]);
  assert.deepEqual(blocks[0].attributes.map((attribute) => attribute.name), ["bucket", "policy", "tags"]);
  assert.equal(blocks[0].blocks[0].type, "lifecycle");
  assert.ok(parseHcl(`resource "a" "b" {\n x = [1\n}`).errors.length);
  assert.ok(parseHcl(`resource "a" "b" {\n x = "open\n}`).errors.length);
  for (const text of ["", "}", "{{{", "=", "\"", "<<EOT", "resource", "a = ${", TERRAFORM_STARTER.slice(0, 2000), "resource \"x\" \"y\" { z = [for a in b : a.c if a.d] }"]) {
    const project = parseTerraform(text);
    checkTerraform(project);
    assertReadable(buildTerraformScene(project));
    const tokens = tokenizeHcl(text);
    tokens.forEach((token, i) => assert.ok(token.end > token.start && (!i || token.start >= tokens[i - 1].end)));
  }
});

test("the example: a network, the traffic through it, and what a role allows", () => {
  assert.deepEqual(checkTerraform(shop), []);
  assert.deepEqual(arrowsOf(shop, "traffic"), ["aws_ecs_service.api > aws_db_instance.orders", "aws_ecs_service.api > aws_sqs_queue.emails", "aws_lb.web > aws_ecs_service.api", "aws_route53_zone.shop > aws_lb.web", "aws_sqs_queue.emails > aws_lambda_function.send_email"]);
  assert.deepEqual(arrowsOf(shop, "access"), ["aws_ecs_service.api > aws_s3_bucket.photos"]);
  assert.deepEqual(shop.cards.filter((item) => item.network).map((item) => item.id), ["aws_lb.web", "aws_ecs_service.api", "aws_db_instance.orders"]);
  assert.deepEqual([card(shop, "aws_lb.web").tier, card(shop, "aws_ecs_service.api").tier], ["public", "private"]);
  assert.deepEqual(card(shop, "aws_lb.web").open, ["443"]);
  assert.deepEqual(shop.networks[0].facts, ["10.0.0.0/16", "4 subnets", "internet gateway"]);
  assert.equal(describeTerraformLink(shop.links.find((link) => link.kind === "access"), shop.nodes), "Allowed by aws_iam_role.api.");
  const steps = assertReadable(buildTerraformScene(shop));
  assert.equal(steps[0].title, "The whole picture");
  assert.ok(steps.some((step) => step.title === "api" && /photos/.test(step.text)));
});

test("security groups show who reaches whom when nothing else does", () => {
  const project = parseTerraform(`
resource "aws_vpc" "v" { cidr_block = "10.0.0.0/16" }
resource "aws_security_group" "app" { vpc_id = aws_vpc.v.id }
resource "aws_security_group" "db" { vpc_id = aws_vpc.v.id }
resource "aws_vpc_security_group_ingress_rule" "db" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = aws_security_group.app.id
  from_port = 5432
  to_port = 5432
  ip_protocol = "tcp"
}
resource "aws_instance" "web" { 
  instance_type = var.size
  vpc_security_group_ids = [aws_security_group.app.id] 
}
variable "size" { default = "t3.micro" }
resource "aws_db_instance" "main" {
  identifier = "customers"
  storage_encrypted = true
  vpc_security_group_ids = [aws_security_group.db.id]
}`);
  assert.deepEqual(arrowsOf(project), ["aws_instance.web > aws_db_instance.main"]);
  assert.equal(describeTerraformLink(project.links[0], project.nodes), "Let in by aws_security_group.db.");
  assert.equal(card(project, "aws_db_instance.main").title, "customers", "main says nothing, the identifier does");
  assert.equal(card(project, "aws_db_instance.main").network, "aws_vpc.v");
  assert.deepEqual(card(project, "aws_instance.web").facts, ["t3.micro"]);
});

test("Azure and Google Cloud", () => {
  const azure = parseTerraform(`
resource "azurerm_virtual_network" "v" { address_space = ["10.1.0.0/16"] }
resource "azurerm_subnet" "s" { virtual_network_name = azurerm_virtual_network.v.name }
resource "azurerm_network_interface" "n" { 
  ip_configuration { 
    subnet_id = azurerm_subnet.s.id 
  }
}
resource "azurerm_linux_virtual_machine" "vm" { 
  size = "Standard_B2s"
  network_interface_ids = [azurerm_network_interface.n.id] 
}`);
  assert.equal(card(azure, "azurerm_linux_virtual_machine.vm").network, "azurerm_virtual_network.v");
  assert.deepEqual(azure.providers, [{ id: "azurerm", region: "" }]);
  const google = parseTerraform(`
provider "google" { region = "europe-west1" }
resource "google_compute_global_forwarding_rule" "web" { target = google_compute_target_https_proxy.p.id }
resource "google_compute_target_https_proxy" "p" { url_map = google_compute_url_map.u.id }
resource "google_compute_url_map" "u" { default_service = google_compute_backend_service.b.id }
resource "google_compute_backend_service" "b" { 
  backend { 
    group = google_compute_region_network_endpoint_group.n.id 
  } 
}
resource "google_compute_region_network_endpoint_group" "n" { 
  cloud_run { 
    service = google_cloud_run_v2_service.api.name 
  } 
}
resource "google_cloud_run_v2_service" "api" { 
  template { 
    volumes { 
      cloud_sql_instance { 
        instances = [google_sql_database_instance.db.connection_name] 
      } 
    } 
  } 
}
resource "google_sql_database_instance" "db" { database_version = "POSTGRES_16" }`);
  assert.deepEqual(arrowsOf(google), ["google_cloud_run_v2_service.api > google_sql_database_instance.db", "google_compute_global_forwarding_rule.web > google_cloud_run_v2_service.api"]);
  [azure, google].forEach((project) => assertReadable(buildTerraformScene(project)));
});

test("modules, switched-off resources and references to other files", () => {
  const project = parseTerraform(`
module "vpc" { 
  source = "terraform-aws-modules/vpc/aws" 
  cidr = "10.0.0.0/16" 
}
module "network" { source = "./network" }
module "api" { 
  source = "./services/api" 
  subnet_ids = module.vpc.private_subnets 
  bucket = aws_s3_bucket.files.arn
}
module "worker" { 
  source = "./worker"
  subnets = module.network.private_subnet_ids 
  queue = aws_sqs_queue.gone.url
}
resource "aws_s3_bucket" "files" {}
resource "aws_instance" "off" { count = 0 }`);
  assert.deepEqual(project.networks.map((network) => network.id), ["module.vpc", "module.network"]);
  assert.equal(card(project, "module.api").network, "module.vpc");
  assert.equal(card(project, "module.worker").network, "module.network");
  assert.ok(arrowsOf(project).includes("module.api > aws_s3_bucket.files"));
  assert.equal(card(project, "aws_instance.off"), undefined);
  const found = checkTerraform(project).map((finding) => finding.resource);
  assert.ok(found.includes("aws_sqs_queue.gone") && found.includes("aws_instance.off"));
  assertReadable(buildTerraformScene(project));
});

test("the checks warn about what the text itself shows", () => {
  const open = (port, cidr) => `resource "aws_security_group" "a" {\n ingress {\n from_port = ${port}\n to_port = ${port}\n protocol = "tcp"\n cidr_blocks = ["${cidr}"]\n }\n}`;
  assert.match(messages(open(22, "0.0.0.0/0")).join(), /whole internet in on SSH \(22\)/);
  assert.deepEqual(messages(open(22, "10.0.0.0/8")), []);
  assert.deepEqual(messages(open(443, "0.0.0.0/0")), []);
  const database = messages(`resource "aws_db_instance" "a" {\n password = "hunter22"\n publicly_accessible = true\n}`).join("\n");
  assert.match(database, /written in the file/);
  assert.match(database, /public address/);
  assert.match(database, /not encrypted/);
  assert.doesNotMatch(messages(`variable "p" { default = "abcdef" }\nresource "aws_db_instance" "a" {\n password = var.p\n storage_encrypted = true\n}`).join(), /written/);
  assert.match(messages(`resource "aws_iam_role_policy" "a" { policy = jsonencode({ Statement = [{ Action = "*", Resource = "*" }] }) }`).join(), /everything on everything/);
  assert.match(messages(`resource "aws_sqs_queue" "a" {}\nresource "aws_sqs_queue" "a" {}`).join(), /error aws_sqs_queue\.a: Declared twice/);
  assert.match(messages(`resource "aws_sqs_queue" "a" {\n name = [1\n}`).join(), /^error/);
});

test("a large project and arrows in circles can be drawn", () => {
  const text = `resource "aws_vpc" "v" { cidr_block = "10.0.0.0/16" }\nresource "aws_subnet" "s" { vpc_id = aws_vpc.v.id }\n${Array.from({ length: 70 }, (_, i) => `resource "aws_lambda_function" "f${i}" {
  runtime = "python3.13"
  environment { 
    variables = { NEXT = aws_sqs_queue.q${(i * 7) % 70}.url, T = aws_dynamodb_table.t${i % 9}.name } 
  }
  ${i % 2 ? "vpc_config {\n subnet_ids = [aws_subnet.s.id]\n }" : ""}
}
resource "aws_sqs_queue" "q${i}" {}
resource "aws_lambda_event_source_mapping" "m${i}" {
  event_source_arn = aws_sqs_queue.q${i}.arn
  function_name = aws_lambda_function.f${i}.arn
}`).join("\n")}\n${Array.from({ length: 9 }, (_, i) => `resource "aws_dynamodb_table" "t${i}" { hash_key = "id" }`).join("\n")}`;
  const started = performance.now();
  const project = parseTerraform(text);
  const tour = assertReadable(buildTerraformScene(project));
  assert.equal(project.cards.length, 149);
  assert.ok(tour.length <= 30);
  assert.ok(performance.now() - started < 8000);
});

test("every picture exists, and what has none gets one drawn", async () => {
  const types = [...(await read("src/features/terraform-studio/terraformTypes.js")).matchAll(/\b((?:aws|azurerm|google|helm)_\w+): \[/g)].map((match) => match[1]);
  assert.ok(types.length > 100);
  types.forEach((type) => { const { icon } = describeType(type); if (icon) assert.ok(existsSync(new URL(`../public${icon}`, import.meta.url)), `${type}: ${icon}`); });
  buildTerraformScene(shop).icons.forEach(({ src }) => assert.ok(src.startsWith("data:") || existsSync(new URL(`../public${src}`, import.meta.url)), src));
  assert.match(terraformIcon({ icon: "", role: "other" }), /^data:image\/svg\+xml,/);
});

test("several files become one text; values and lock files stay out", async () => {
  const file = (name, text) => ({ name, size: text.length, text: async () => text });
  const joined = await joinTerraformFiles([file("web.tf", "b"), file("prod.tfvars", "secret"), file("main.tf", "a"), file(".terraform.lock.hcl", "x"), file("variables.tf", "v")]);
  assert.equal(joined.text, "# ===== variables.tf =====\n\nv\n\n# ===== main.tf =====\n\na\n\n# ===== web.tf =====\n\nb\n");
  assert.deepEqual(joined.skipped, ["prod.tfvars", ".terraform.lock.hcl"]);
  await assert.rejects(joinTerraformFiles([file("terraform.tfstate", "{}")]), /\.tf files/);
});

test("the Terraform studio can be found where the others are", async () => {
  const [app, tools, commands, studio, shared] = await Promise.all(["src/App.jsx", "src/components/app/MoreTools.jsx", "src/features/commands/commandRegistry.js", "src/features/terraform-studio/ui/TerraformStudio.jsx", "src/features/devops/devopsStudio.js"].map(read));
  assert.match(app, /const TerraformStudio = lazy\(/);
  assert.match(app, /setTerraformStudioOpen\(id === "terraform"\)/);
  assert.match(tools, /\["terraform", "Terraform Studio"/);
  assert.match(commands, /openTerraformStudio\?\.\(\)/);
  assert.match(studio, /if \(text !== TERRAFORM_STARTER \|\| readStudioDraft\(/);
  assert.match(shared, /\["terraform", "Terraform"\]/);
});

test("arrows that go both ways, or are dashed, do not share a point", () => {
  const { skeleton, ties } = buildTerraformScene(shop);
  const arrow = (from, to) => { const own = (address) => skeleton.find((element) => element.customData.terraformAddress === address).id; return skeleton.find((element) => element.id === ties.find((tie) => tie.from === own(from) && tie.to === own(to)).id); };
  const ends = ({ x, y, points }) => [[x, y], [x + points.at(-1)[0], y + points.at(-1)[1]]];
  const [, sent] = ends(arrow("aws_ecs_service.api", "aws_sqs_queue.emails"));
  const [taken] = ends(arrow("aws_sqs_queue.emails", "aws_lambda_function.send_email"));
  assert.ok(sent[0] === taken[0] && Math.abs(sent[1] - taken[1]) > 10);
  assert.ok(Math.abs(arrow("aws_ecs_service.api", "aws_s3_bucket.photos").y - arrow("aws_ecs_service.api", "aws_db_instance.orders").y) > 10);
  // A network is only as tall as its cards need, whatever they are connected to outside of it.
  const boxes = skeleton.filter((element) => element.type === "rectangle" && !element.id);
  assert.ok(boxes.at(-1).height < 320);
});
