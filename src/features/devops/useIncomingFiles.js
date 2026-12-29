import { useEffect, useRef } from "react";

/** Files that a studio is opened with (picked or dropped on the welcome page) go the way of its own Import button, once. */
export function useIncomingFiles(files, importFiles) {
  const taken = useRef(null);
  useEffect(() => {
    if (!files?.length || taken.current === files) return;
    taken.current = files;
    importFiles({ target: { files, value: "" } });
  }, [files, importFiles]);
}
