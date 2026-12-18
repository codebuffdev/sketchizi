/** Count + summed versions: changes whenever any element is added, removed or edited (Excalidraw bumps version). */
export function elementsVersionKey(elements) {
  let count = 0;
  let versions = 0;
  for (const element of elements || []) {
    if (!element) continue;
    count += 1;
    versions += Number(element.version) || 0;
  }
  return `${count}:${versions}`;
}
