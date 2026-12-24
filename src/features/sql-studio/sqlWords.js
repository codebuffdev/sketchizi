// Says in plain words what a foreign key means.

const ON_DELETE = {
  CASCADE: (one, many) => `Deleting a row of ${one} also deletes its rows in ${many}.`,
  "SET NULL": (one, many) => `Deleting a row of ${one} keeps its rows in ${many}, without a link.`,
  "SET DEFAULT": (one, many) => `Deleting a row of ${one} moves its rows in ${many} to the default one.`,
};

/** `link` from parseSqlSchema(): what it says about the two tables, and about deleting. */
export function describeLink({ from, to, single, optional, onDelete }) {
  if (!to) return "";
  const own = from === to;
  const first = `Each row of ${from} belongs to ${optional ? "one row, or none," : "one row"} of ${own ? "the same table" : to}.`;
  const second = single ? `A row of ${to} has at most one.` : `A row of ${to} can have many.`;
  const last = ON_DELETE[onDelete]?.(to, own ? "it" : from) || `A row of ${to} cannot be deleted while it has any.`;
  return `${first} ${second} ${own && ON_DELETE[onDelete] ? last.replace("its rows in it", "the rows that point to it") : last}`;
}
