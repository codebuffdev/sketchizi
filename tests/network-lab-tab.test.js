import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyPlan, planTargets, shorterRoutes } from "../src/features/network-lab/applyPlan.js";
import { adviceFor, shortProblem } from "../src/features/network-lab/networkAdvice.js";
import { autoSetup } from "../src/features/network-lab/networkAutoSetup.js";
import { EXAMPLES } from "../src/features/network-lab/networkExamples.js";
import { applyFix } from "../src/features/network-lab/networkFixes.js";
import { areaAround, noteLines, pasteItems, removeItems, withInside } from "../src/features/network-lab/networkMarks.js";
import { routerJobs, shortAddress } from "../src/features/network-lab/networkConfigText.js";
import { H, W, cableLabels, cableLines } from "../src/features/network-lab/networkGeometry.js";
import { exampleLab } from "../src/features/network-lab/networkExample.js";
import { pictureSvg } from "../src/features/network-lab/networkPicture.js";
import { patchConfig, patchPort, readLab, renameDevice } from "../src/features/network-lab/networkModel.js";
import { findProblems, mainAddress, ping } from "../src/features/network-lab/networkSim.js";
import { createLab, describeLab, setLabDescriber } from "../src/features/network-lab/newLab.js";
import { labInWords } from "../src/features/network-lab/networkWords.js";
import { resolveCloudTabMode, tabPatchForMode, withTabModeExtension } from "../src/features/workspace/cloudTabMode.js";
import { isPristineCanvas } from "../src/features/workspace/tabClose.js";
import { buildAiContext } from "../src/features/ai/workspaceContextBuilder.js";
import { buildTabNotionContent } from "../src/features/notion/notionTabContent.js";

const by = (lab, name) => lab.devices.find((device) => device.name === name);
const choice = (lab, label, network, prefix) => { const { device, port } = planTargets(lab).find((target) => target.label === label); return { device, port, network, prefix }; };
const everyoneReachesEveryone = (lab) => {
  const hosts = lab.devices.filter((device) => ["pc", "server"].includes(device.kind));
  for (const from of hosts) for (const to of hosts) if (from !== to) assert.equal(ping(lab, from.id, mainAddress(to)).ok, true, `${from.name} to ${to.name}`);
};

test("planned networks go onto the routers and everything that named the old addresses follows", () => {
  const lab = exampleLab();
  assert.ok(planTargets(lab).some((target) => target.label === "R1 Gi0/0.10" && target.now === "192.168.10.0/24"));
  const done = applyPlan(lab, [choice(lab, "R1 Gi0/0.10", "172.16.0.0", 25), choice(lab, "R1 Gi0/0.20", "172.16.0.128", 26), choice(lab, "R2 Gi0/0", "172.16.0.192", 27), choice(lab, "R1 Gi0/1", "172.16.0.224", 30)]);
  assert.equal(done.error, undefined);
  everyoneReachesEveryone(done.lab);
  assert.equal(findProblems(done.lab).filter((problem) => problem.level !== "setup").length, 0);
  assert.match(mainAddress(by(done.lab, "Sales-PC")), /^172\.16\.0\./, "the machine on DHCP got a new address from the moved pool");
  assert.equal(mainAddress(by(lab, "Dev-PC")), "192.168.20.10", "the network itself is only changed when the result is used");
  assert.ok(done.changes.some((change) => change.includes("Dev-PC")));
});

test("a plan that cannot work is refused", () => {
  const lab = exampleLab();
  assert.match(applyPlan(lab, []).error, /Choose/);
  assert.match(applyPlan(lab, [choice(lab, "R1 Gi0/0.20", "172.16.0.0", 30)]).error, /room for 2 addresses/);
  assert.match(applyPlan(lab, [choice(lab, "R1 Gi0/1", "172.16.0.0", 30), choice(lab, "R2 Gi0/1", "172.16.0.4", 30)]).error, /both ends|same network/);
  assert.match(applyPlan(lab, [choice(lab, "R1 Gi0/1", "192.168.10.0", 30)]).error, /overlap/);
});

test("a network is stored with its tab, on this device and in the cloud", () => {
  const networkLab = exampleLab("Office");
  const extensions = withTabModeExtension({}, { type: "network", networkLab });
  const document = JSON.parse(JSON.stringify({ elements: [], extensions }));
  assert.equal(resolveCloudTabMode(document), "network");
  assert.deepEqual(readLab(tabPatchForMode("network", document).networkLab), readLab(networkLab));
  assert.equal(isPristineCanvas({ tab: { type: "network", networkLab: createLab() } }), true);
  assert.equal(isPristineCanvas({ tab: { type: "network", networkLab } }), false);
});

test("AI Ask and Notion get the network in words", () => {
  const lab = exampleLab();
  assert.deepEqual(describeLab(lab), { devices: [], cables: [] });
  setLabDescriber(labInWords);
  const context = buildAiContext({ mode: "network", network: describeLab(lab) });
  assert.equal(context.elementCount > lab.devices.length + lab.links.length, true);
  assert.match(JSON.stringify(context), /ip route 0\.0\.0\.0/);
  const { markdown } = buildTabNotionContent({ networkLab: lab }, "network");
  assert.match(markdown, /## R1\n\nRouter\n\n```\nhostname R1/);
  assert.match(markdown, /- R1 Gi0\/0 – SW1 Gi0\/1/);
  setLabDescriber(null);
});

test("the tab loads with its first use and its content is saved like that of the other content tabs", () => {
  const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
  const app = read("App.jsx"), hook = read("hooks/useWorkspaceTabs.js");
  assert.match(app, /const NetworkTab = lazy\(\(\) => import\(/);
  assert.match(app, /saveNetworkLabToCloud\(networkSaveTabId, networkLabForSave\)/);
  assert.match(hook, /isNetworkTab \? `Network \$\{nextNetworkNumber\}`/);
  for (const path of ["App.jsx", "hooks/useWorkspaceTabs.js", "features/workspace/tabClose.js", "features/workspace/newFileDocument.js", "features/ai/workspaceContextBuilder.js", "features/notion/notionTabContent.js"]) assert.doesNotMatch(read(path), /^import .*network-lab\/(?!newLab)/m, `${path} pulls the simulator into the first load`);
  const tab = read("features/network-lab/NetworkTab.jsx");
  assert.match(tab, /useFlushOnLeave\(flush\)/);
});

test("several routes the same way are joined, and nothing else is", () => {
  const start = exampleLab(), id = by(start, "R1").id, route = (net, prefix, via) => ({ net, prefix, via });
  const lab = patchConfig(start, id, { routes: [route("10.1.0.0", 24, "10.0.0.2"), route("10.1.1.0", 24, "10.0.0.2"), route("10.1.2.0", 24, "203.0.113.1"), route("0.0.0.0", 0, "10.0.0.2")] });
  const [found, more] = shorterRoutes(lab);
  assert.equal(more, undefined);
  assert.deepEqual(found.to, ["10.1.0.0/23"]);
  assert.deepEqual(by(found.lab, "R1").config.routes.map((item) => `${item.net}/${item.prefix} ${item.via}`), ["10.1.2.0/24 203.0.113.1", "0.0.0.0/0 10.0.0.2", "10.1.0.0/23 10.0.0.2"]);
  assert.deepEqual(shorterRoutes(start), []);
  // A smaller network inside the group goes another way: joining the rest could take its packets along.
  const inside = patchConfig(start, id, { routes: [route("10.1.0.0", 16, "10.0.0.2"), route("10.1.1.0", 25, "10.0.0.2"), route("10.1.1.0", 24, "203.0.113.1")] });
  assert.deepEqual(shorterRoutes(inside), []);
});

test("pressing the offered button until it is gone repairs the broken example", () => {
  let lab = EXAMPLES.find((item) => item.id === "broken").make(), pressed = 0;
  const advice = () => adviceFor(findProblems(lab), autoSetup(lab).changes.length > 0);
  assert.equal(advice().length, 4, "the four faults, without what follows from them");
  assert.ok(advice().every((item) => item.fix && !item.setup));
  for (; advice()[0]?.fix && pressed < 8; pressed += 1) lab = applyFix(lab, advice()[0].fix);
  if (advice()[0]?.setup) lab = autoSetup(lab).lab;
  assert.deepEqual(advice(), []);
  everyoneReachesEveryone(lab);
});

test("a healthy network says nothing, and one that only waits for addresses offers to fill them in", () => {
  assert.deepEqual(adviceFor(findProblems(exampleLab()), false), []);
  const [only, more] = adviceFor([{ level: "setup", text: "PC1 has no address yet.", device: "a" }], true);
  assert.equal(only.setup, true);
  assert.equal(more, undefined);
  const stuck = adviceFor([{ level: "warn", text: "w", device: "a" }, { level: "bad", text: "b", device: "a" }], true);
  assert.deepEqual(stuck.map((item) => item.text.slice(0, 1)), ["T", "b", "w"], "what no button repairs comes last, the worst first");
});

test("a card says what is wrong with its machine in a few words that fit", () => {
  const lab = EXAMPLES.find((item) => item.id === "broken").make(), problems = findProblems(lab);
  const said = (name) => shortProblem(problems, by(lab, name).id)?.text;
  assert.equal(said("Dev-PC"), "wrong gateway");
  assert.equal(said("SW1"), "VLAN is missing");
  assert.equal(said("Sales-PC"), undefined);
  for (const text of ["R1 and R2 both have the address 10.0.0.1.", "PC1 did not get an address.", "NAT on R1 uses the pool x, which does not exist.", "R1 and R2 do not exchange routes (OSPF): the areas differ."]) assert.ok(shortProblem([{ level: "bad", text, device: "a" }], "a").text.length <= 16, text);
});

test("machines of older networks still stand clear of each other", () => {
  assert.ok(W <= 154, "new machines used to be placed at least 154 apart");
});

test("a machine plugged into a VLAN that does not exist is moved to the one where its gateway is", () => {
  const lab = EXAMPLES.find((item) => item.id === "office").make(), wrong = patchPort(lab, by(lab, "SW1").id, "Fa0/3", { vlan: 30 });
  const [first, ...others] = adviceFor(findProblems(wrong));
  assert.equal(first.fix.label, "Put SW1 Fa0/3 in VLAN 20");
  assert.deepEqual(others, [], "the same repair is offered once");
  assert.deepEqual(findProblems(applyFix(wrong, first.fix)), []);
  const asking = ["a", "b"].map((device) => ({ level: "warn", text: `${device} did not get an address.`, device, fix: { type: "lease", device, label: "Ask again" } }));
  assert.equal(adviceFor(asking).length, 2);
});

test("no address on a cable covers a machine or another address, in any example", () => {
  for (const { id, make } of EXAMPLES) for (const ports of [() => false, () => true]) {
    const lab = make(), labels = cableLabels(lab, cableLines(lab), { ports, addresses: true });
    const boxes = [...lab.devices.map((device) => ({ left: device.x, right: device.x + W, top: device.y, bottom: device.y + H })), ...labels.map(({ x, y, width, height }) => ({ left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 }))];
    boxes.forEach((a, index) => boxes.slice(index + 1).forEach((b) => assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${id}: ${JSON.stringify([a, b])}`)));
  }
  const lab = EXAMPLES.find((item) => item.id === "office").make(), said = cableLabels(lab, cableLines(lab), { addresses: true }).flatMap((item) => item.rows);
  for (const text of ["10.0.0.1/30", "10.0.0.2/30", "VLAN 10: 192.168.10.1"]) assert.ok(said.includes(text), text);
  assert.deepEqual(cableLabels(lab, cableLines(lab)), []);
});

test("the card of a router says what it does, or how many networks it joins when it only passes packets on", () => {
  const card = (id, name) => shortAddress(by(EXAMPLES.find((item) => item.id === id).make(), name)), office = by(EXAMPLES.find((item) => item.id === "office").make(), "R1");
  assert.equal(card("office", "R1"), "NAT, DHCP");
  assert.equal(card("office", "R2"), "2 networks");
  const busy = { ...office, config: { ...office.config, ospf: { networks: [] }, dnsServer: true } };
  assert.equal(shortAddress(busy), "NAT, DHCP +2");
  assert.deepEqual(routerJobs(busy.config), ["NAT", "DHCP", "OSPF", "DNS"]);
});

test("areas and notes: read, moved with what stands in them, copied, removed, and in the picture", () => {
  const office = EXAMPLES.find((item) => item.id === "office").make(), ids = ["R2", "SW2", "Branch-PC"].map((name) => by(office, name).id);
  assert.equal("marks" in readLab(office), false, "a network without them is stored as before");
  const area = { id: "area-1", kind: "area", text: "Branch", ...areaAround(ids.map((id) => office.devices.find((device) => device.id === id))) }, note = { id: "note-1", kind: "note", x: area.x + 30, y: area.y + 45, text: "Rented until May & June" };
  const lab = readLab({ ...office, marks: [area, note, { id: "area-1", kind: "area" }, { id: "x", kind: "circle" }, null] });
  assert.deepEqual(lab.marks.map((mark) => mark.id), ["area-1", "note-1"]);
  assert.deepEqual(withInside(lab, ["area-1"]).sort(), ["area-1", "note-1", ...ids].sort());
  assert.deepEqual(withInside(lab, [ids[0]]), [ids[0]]);
  const emptied = removeItems(lab, ["area-1"]);
  assert.equal(emptied.devices.length, office.devices.length, "what stood in the area stays");
  assert.deepEqual(emptied.marks.map((mark) => mark.id), ["note-1"]);
  const pasted = pasteItems(lab, lab, ["note-1", ids[2]], { x: 10, y: 10 });
  assert.equal(pasted.ids.length, 2);
  assert.equal(pasted.lab.marks.length, 3);
  assert.equal(pasted.lab.devices.length, office.devices.length + 1);
  const { svg } = pictureSvg(lab);
  assert.match(svg, />Branch<\/text>/);
  assert.match(svg, />Rented until May &amp; June<\/text>/);
  assert.deepEqual(labInWords(lab).areas, ["Branch: R2, SW2, Branch-PC"]);
  assert.deepEqual(labInWords(lab).notes, ["Rented until May & June"]);
  assert.ok(noteLines(`one two ${"x".repeat(90)}\n\nend`).every((line) => line.length <= 34));
});

test("a machine gets a new name only when it is a good one", () => {
  const lab = exampleLab(), router = by(lab, "R1");
  assert.match(renameDevice(lab, router, "Main office").error, /hyphens/);
  assert.match(renameDevice(lab, router, "").error, /needs a name/);
  assert.match(renameDevice(lab, router, lab.devices.find((device) => device.id !== router.id).name).error, /already called/);
  assert.equal(renameDevice(lab, router, "R1").lab, lab);
  assert.equal(by(renameDevice(lab, router, "Edge").lab, "Edge").id, router.id);
});
