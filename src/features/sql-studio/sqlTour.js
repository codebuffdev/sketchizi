// The steps that explain a database diagram: each table that others point to, then the tables that connect two others.
import { count, listOf } from "../diagram-tour/tourWords.js";

const MOST_STEPS = 20;

/** `[{ kicker, title, text, show: [table ids], links: [[from, to]] }]`, the table a step is about first; `group` when it is about all of them. `order` is the way tables are read. */
export function sqlTour(schema, { order, isJoin }) {
  const known = schema.links.filter((link) => link.to);
  if (!known.length) return [];
  const byId = new Map(schema.tables.map((table) => [table.id, table]));
  const steps = [{
    kicker: "Database", title: schema.name || "The whole picture", show: [], links: [],
    text: `${count(schema.tables.length, "table")} and ${count(known.length, "link")}. Read it from left to right: the tables on the left are the ones that others belong to.`,
  }];

  const pointedTo = order.filter((id) => known.some((link) => link.to === id));
  // In a very large database only the tables with the most links get a step of their own.
  const weight = (id) => known.filter((link) => link.to === id).length;
  const chosen = new Set([...pointedTo].sort((a, b) => weight(b) - weight(a)).slice(0, MOST_STEPS));
  pointedTo.filter((id) => chosen.has(id)).forEach((id) => {
    const own = known.filter((link) => link.to === id && link.from === id);
    const incoming = known.filter((link) => link.to === id && link.from !== id);
    const many = listOf(incoming.filter((link) => !link.single).map((link) => link.from));
    const one = listOf(incoming.filter((link) => link.single).map((link) => link.from));
    const gone = listOf(incoming.filter((link) => link.onDelete === "CASCADE").map((link) => link.from));
    steps.push({
      kicker: "Table", title: id, show: [id, ...incoming.map((link) => link.from)], links: incoming.map((link) => [link.from, id]),
      text: [
        many && `One row of ${id} can have many rows in ${many}.`,
        one && `${many ? "It" : `One row of ${id}`} has at most one row in ${one}.`,
        own.length && `Through ${listOf(own.flatMap((link) => link.columns))}, a row can also point to another row of ${id} itself.`,
        gone && `Deleting it also deletes its rows in ${gone}.`,
      ].filter(Boolean).join(" "),
    });
  });

  order.filter((id) => isJoin(byId.get(id))).slice(0, MOST_STEPS).forEach((id) => {
    const links = known.filter((link) => link.from === id && link.to !== id);
    const ends = [...new Set(links.map((link) => link.to))];
    steps.push({
      kicker: "Connecting table", title: id, show: [id, ...ends], links: ends.map((to) => [id, to]),
      text: ends.length === 2
        ? `${id} connects ${ends[0]} and ${ends[1]}. One row of ${ends[0]} can go with many rows of ${ends[1]}, and the other way round. Each row here is one such pair.`
        : `${id} connects ${listOf(ends)}. Each row here is one combination of them.`,
    });
  });

  const alone = order.filter((id) => !schema.links.some((link) => link.to && (link.from === id || link.to === id)));
  if (alone.length) steps.push({ kicker: "Not linked", title: alone.length === 1 ? alone[0] : count(alone.length, "table"), show: alone, group: alone.length > 1, links: [], text: `No foreign key connects ${listOf(alone)} to another table.` });
  return steps;
}
