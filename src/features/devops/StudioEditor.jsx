import { forwardRef, useCallback, useImperativeHandle, useMemo, useRef, useState } from "react";
import { blockEnd, linesInWords } from "./studioLines.js";
import { editorGutter, replaceEditorText, useStudioFontSize } from "./studioEditor.js";

const LINE_HEIGHT = 1.65;

/**
 * The coloured text editor of the SQL and Terraform studios. `colour(text)` cuts the text into lines of pieces
 * (`[[{ text, className }]]`); a new line goes further in after one that ends like `opens`. `file` is the name above it.
 * The ref has showLine(line, name), which marks the block that starts there until the text changes.
 */
const StudioEditor = forwardRef(function StudioEditor({ name, file = name, edited = false, value, onChange, colour, opens, status = null }, ref) {
  const [fontSize, setFontSize] = useStudioFontSize();
  const [scrollTop, setScrollTop] = useState(0);
  const [shown, setShown] = useState(null); // { line, to, name, value }
  const editorRef = useRef(null);
  const highlightRef = useRef(null);

  const showLine = useCallback((line, called = "") => {
    const editor = editorRef.current;
    if (!editor || line === undefined) return;
    const start = value.split("\n").slice(0, line).reduce((sum, text) => sum + text.length + 1, 0);
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(start, start);
    editor.scrollTop = Math.max(0, (line - 2) * fontSize * LINE_HEIGHT);
    editor.scrollLeft = 0;
    editor.scrollIntoView({ block: "nearest" });
    setShown({ line, to: blockEnd(value, line), name: called, value });
  }, [fontSize, value]);
  useImperativeHandle(ref, () => ({ showLine }), [showLine]);

  const handleKeyDown = (event) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    // The new line starts where this one does, and further in after an opening bracket.
    const editor = event.currentTarget;
    const before = value.slice(0, editor.selectionStart);
    const line = before.slice(before.lastIndexOf("\n") + 1);
    const inserted = `\n${line.match(/^\s*/)[0]}${opens.test(line.trimEnd()) ? "  " : ""}`;
    event.preventDefault();
    const caret = editor.selectionStart + inserted.length;
    const next = before + inserted + value.slice(editor.selectionEnd);
    replaceEditorText(editor, () => onChange(next), caret);
  };

  const marked = shown?.value === value ? shown : null;
  const coloured = useMemo(() => colour(value), [colour, value]);
  const lineCount = coloured.length;
  const lineNumbers = useMemo(() => Array.from({ length: lineCount }, (_, i) => <span key={i}>{i + 1}</span>), [lineCount]);
  const highlighted = useMemo(() => coloured.map((pieces, i) => (
    <span className={marked && i >= marked.line && i <= marked.to ? "docker-yaml-line devops-shown-line" : "docker-yaml-line"} key={i}>
      {pieces.map((piece, k) => <span key={k} className={piece.className}>{piece.text}</span>)}{"\n"}
    </span>
  )), [coloured, marked]);
  const text = { fontSize: `${fontSize}px`, lineHeight: LINE_HEIGHT };

  return <section className="docker-studio-yaml-pane" aria-label={`${name} editor`}>
    <div className="docker-studio-pane-heading">
      <div><h2>{file}</h2>{edited && <em>Edited</em>}</div>
      <span className="devops-where" role="status">{marked && linesInWords(marked.name, marked.line, marked.to)}</span>
    </div>
    <div className="docker-studio-yaml-shell" style={{ "--ds-gutter": `${editorGutter(lineCount, fontSize)}px` }}>
      <div className="docker-studio-yaml-gutter" aria-hidden="true" style={text}><div style={{ transform: `translateY(-${scrollTop}px)` }}>{lineNumbers}</div></div>
      <pre className="docker-studio-yaml-highlight" aria-hidden="true" ref={highlightRef} style={text}>{highlighted}</pre>
      <textarea ref={editorRef} className="docker-studio-yaml-input" aria-label={name} value={value} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off" style={text}
        onChange={(event) => onChange(event.target.value)} onKeyDown={handleKeyDown}
        onScroll={(event) => { setScrollTop(event.target.scrollTop); if (highlightRef.current) { highlightRef.current.scrollTop = event.target.scrollTop; highlightRef.current.scrollLeft = event.target.scrollLeft; } }} />
    </div>
    <div className="docker-studio-yaml-status"><span>{lineCount} lines</span>{status}
      <div className="docker-studio-font-controls">
        <button type="button" onClick={() => setFontSize((size) => Math.max(10, size - 1))} disabled={fontSize <= 10} aria-label={`Decrease ${name} font size`}>A−</button>
        <output>{fontSize}px</output>
        <button type="button" onClick={() => setFontSize((size) => Math.min(20, size + 1))} disabled={fontSize >= 20} aria-label={`Increase ${name} font size`}>A+</button>
      </div>
    </div>
  </section>;
});
export default StudioEditor;

/** Text cut into coloured pieces, line by line: `tokens` are `{ start, end }`, `classOf(token, text)` gives a class name. */
export function colourLines(source, tokens, classOf) {
  const lines = [[]];
  const put = (text, className) => text.split("\n").forEach((piece, i) => { if (i) lines.push([]); if (piece) lines[lines.length - 1].push({ text: piece, className }); });
  let at = 0;
  tokens.forEach((token) => {
    put(source.slice(at, token.start), "");
    const text = source.slice(token.start, token.end);
    put(text, classOf(token, text));
    at = token.end;
  });
  put(source.slice(at), "");
  return lines;
}
