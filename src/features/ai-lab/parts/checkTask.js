const near = (a, b) => typeof a === "number" && Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
/** Compares each number with the lab's: `{ ok, rows: [{ args, got, expected, wrong: [names] }], text }`. */
export function checkTask(task, values) {
  const rows = task.calls.map((args, index) => {
    const expected = [task.expect(...args)].flat(), value = values[index], got = Array.isArray(value) ? value : typeof value === "number" ? [value] : null;
    const wrong = !got ? task.parts : task.parts.filter((_, part) => !near(got[part], expected[part]));
    return { args, got: got || value, expected, wrong: got && got.length > expected.length && !wrong.length ? ["the number of results"] : wrong };
  });
  const parts = [...new Set(rows.flatMap((row) => row.wrong))], bad = rows.filter((row) => row.wrong.length), odd = rows.find((row) => !Array.isArray(row.got));
  if (!bad.length) return { ok: true, rows, text: `All ${rows.length} tests are right.` };
  const what = odd ? `Your function returned ${odd.got?.not || "nothing"}, not ${task.parts.length > 1 ? `a list of ${task.parts.length} numbers` : "a number"}.` : `Wrong: ${parts.join(", ")}.${task.parts.length > parts.length ? ` Right: ${task.parts.filter((part) => !parts.includes(part)).join(", ")}.` : ""}`;
  return { ok: false, rows, text: `${what} ${rows.length - bad.length} of ${rows.length} tests are right.` };
}
