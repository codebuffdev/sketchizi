/**
 * Mind map -> hierarchical Markdown for "Send to → Outline for Pages".
 *
 *   # Root
 *   ## Level 1
 *   - Level 2
 *     - Level 3
 *       - Level 4
 *
 * Sibling order is the order the branches were built in. Collapsed branches are exported in full: collapsing is a
 * view choice, not a deletion.
 */
import type { MindMap, MindNodeData } from "./mindMapModel.ts";

const LABELS: Record<string, string> = { note: "Note", question: "Question", insight: "Insight", hypothesis: "Hypothesis" };

const line = (node: MindNodeData): string => {
  const text = node.text.replace(/\s+/g, " ").trim() || "Untitled";
  return node.marker && LABELS[node.marker] ? `**${LABELS[node.marker]}:** ${text}` : text;
};

export function mindMapToMarkdown(map: MindMap): string {
  const children = new Map<string, MindNodeData[]>();
  let root: MindNodeData | undefined;
  for (const node of map.nodes) {
    if (node.parentId === null) { root ??= node; continue; }
    const list = children.get(node.parentId);
    if (list) list.push(node); else children.set(node.parentId, [node]);
  }
  if (!root) return "";
  const out: string[] = [`# ${line(root)}`, ""];
  const seen = new Set<string>([root.id]);
  const walk = (node: MindNodeData, depth: number) => {
    for (const child of children.get(node.id) ?? []) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      if (depth === 1) {
        // Blank line before each heading keeps every Markdown renderer (and Pages' import) happy.
        if (out[out.length - 1] !== "") out.push("");
        out.push(`## ${line(child)}`, "");
      } else {
        out.push(`${"  ".repeat(depth - 2)}- ${line(child)}`);
      }
      walk(child, depth + 1);
    }
  };
  walk(root, 1);
  return `${out.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
}

/** Several maps on one board: each is its own `# Root` document block, separated by a blank line. */
export function mindMapsToMarkdown(maps: readonly MindMap[]): string {
  return maps.map(mindMapToMarkdown).filter(Boolean).join("\n");
}
