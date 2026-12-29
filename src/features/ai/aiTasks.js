// Questions that lead to more than an answer: a drawing, or code for a wireframe. The question itself says what is
// wanted, so asking again, or picking a lost answer up later, still knows it.

const HOW_TO_DRAW = "\n\nSuggest it as a plain list of links, one on each line, written exactly like this:\nSign-up form -> Email valid? : sent\nThe words after the colon are optional. Give each part a short name and use the same name every time. Write nothing else.";
export const WIREFRAME_QUESTION = "Write the HTML and CSS for the wireframe I selected.";
export const MOST_LINKS = 60;

export const drawQuestion = (text) => `Draw this: ${text.trim()}${HOW_TO_DRAW}`;
export const isDrawQuestion = (question) => String(question || "").endsWith(HOW_TO_DRAW);
/** A question as the person wrote it. */
export const shownQuestion = (question) => (isDrawQuestion(question) ? question.slice(0, -HOW_TO_DRAW.length) : question);
/** How much a person may write when a drawing is asked for; the service takes 4000 characters. */
export const DRAW_ROOM = HOW_TO_DRAW.length + 20;

const clean = (name) => name.replace(/[*`"]/g, "").replace(/^\[(.*)\]$/, "$1").trim().slice(0, 80);
/** The links in an answer: [{ from, to, label }]. A line can hold a chain, "A -> B -> C". */
export function readLinks(answer) {
  const links = [];
  for (const line of String(answer || "").split("\n")) {
    const parts = line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").split(/\s*(?:-{1,2}>|→|=>)\s*/);
    if (parts.length < 2) continue;
    const [last, ...words] = parts.pop().split(/\s*:\s+|\s+:\s*/);
    const names = [...parts, last].map(clean);
    if (names.some((name) => !name)) continue;
    names.slice(1).forEach((to, index) => {
      const from = names[index], label = index === names.length - 2 ? clean(words.join(": ")) : "";
      if (from !== to && !links.some((link) => link.from === from && link.to === to)) links.push({ from, to, label });
    });
  }
  return links.slice(0, MOST_LINKS);
}

/** The part of a scene a question is about: for a wireframe only what is selected, with the texts in it. */
export function elementsForQuestion(question, elements, selectedIds) {
  if (question !== WIREFRAME_QUESTION) return elements;
  const chosen = new Set(elements.filter((element) => selectedIds[element.id]).map((element) => element.id));
  return elements.filter((element) => !element.isDeleted && (chosen.has(element.id) || chosen.has(element.containerId) || chosen.has(element.frameId)));
}
