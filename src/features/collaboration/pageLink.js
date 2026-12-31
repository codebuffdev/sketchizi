const SEND_MS = 120;

/**
 * Between the room and the editor of a page, which holds its own live copy: `push` takes every change of it, `subscribe`
 * hands it what others did. While the page is not on screen the tab's stored copy takes its place.
 */
export function createPageLink({ pageRef, read, write, send }) {
  let editor = null, latest = null, timer = 0;

  const flush = () => {
    clearTimeout(timer);
    timer = 0;
    const content = latest;
    latest = null;
    return Boolean(content && pageRef.current?.read(content));
  };
  const show = (change) => {
    const page = pageRef.current;
    if (editor) { editor(change); return; }
    const before = read();
    if (!before) return;
    const after = change(before);
    write(after);
    page.noteShown(after);
  };

  return {
    flush,
    reset() { clearTimeout(timer); timer = 0; latest = null; },
    push(content) {
      if (!pageRef.current) return;
      latest = content;
      if (!timer) timer = setTimeout(() => { if (flush()) send(); }, SEND_MS);
    },
    /** `onChange` gets a function that turns the editor's content into what it should be, and answers with `shown`. */
    subscribe(onChange) {
      editor = onChange;
      if (pageRef.current?.ready) editor((content) => pageRef.current.all(content));
      return () => {
        if (editor !== onChange) return;
        if (flush()) send();
        editor = null;
      };
    },
    mergeTexts: (base, mine, theirs) => pageRef.current?.mergeTexts(base, mine, theirs) ?? theirs,
    /** For an editor that let changes wait, while a word was being composed. */
    pull() { if (flush()) send(); if (pageRef.current?.ready) editor?.((content) => pageRef.current.all(content)); },
    /** What the editor has after a change from the room: it may write a page a little differently. */
    shown(content) { pageRef.current?.noteShown(content); },
    /** Returns the page as the room should have it. */
    receive(elements, files, joining) {
      const page = pageRef.current;
      if (page.ready) flush();
      const hasPicture = page.receiveFiles(files), first = !page.ready, changes = page.receive(elements);
      if (!page.ready) page.seed(latest || read(), null); // the room is gone and starts again from this copy
      else if (first || joining) show((content) => page.all(content));
      else if (changes.size || hasPicture) show((content) => page.write(content, changes));
      latest = null;
      return page.scene();
    },
  };
}
