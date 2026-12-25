import { useMemo } from "react";
import { Choice, Section } from "../../../network-lab/NetworkFields.jsx";
import Columns, { Code, Numbers } from "../../parts/Columns.jsx";
import TextBox from "../../parts/TextBox.jsx";
import Tokens from "../../parts/Tokens.jsx";
import { MAX_TEXT, WAYS } from "./content.js";
import { LAB_JOINS, cut } from "./cut.js";

const SAYS = {
  chars: "Every letter, sign and space is a token. Its number is its place in Unicode, the list of all letters.",
  words: "Every word is a token, from a list of the 46 words that the lab knows. Capital letters do not count here.",
  pieces: `Common pieces were learned from the lab’s own sentences with ${LAB_JOINS} joins. A new word falls apart into smaller pieces. ␣ is a space.`,
};
export default function CutSection({ settings: { cut: { text, way } }, set, side, lit }) {
  const all = useMemo(() => Object.fromEntries(Object.keys(WAYS).map((key) => [key, cut(text, key)])), [text]), tokens = all[way], unknown = tokens.filter((token) => !token.known).length;
  const ids = tokens.slice(0, 12).map(({ id, known }) => (known ? id : "?"));
  return (
    <Columns lit={lit}
      settings={<>
        <Section title="The text"><TextBox label="Your text" value={text} max={MAX_TEXT} rows={5} hint="Try a name, a typing mistake, another language or an emoji." onChange={(value) => set("cut", { text: value })} /></Section>
        <Section title="Cut it into"><Choice label="Cut it into" value={way} options={Object.entries(WAYS)} onChange={(value) => set("cut", { way: value })} /><p className="nl-hint">{SAYS[way]}</p></Section>
        <button type="button" className="nl-btn" onClick={() => set("cut", null)}>Back to the start</button>
      </>}
      stage={<>
        <Tokens items={tokens} label={`The text cut into ${WAYS[way].toLowerCase()}`} />
        <p className="ai-count" role="status"><strong>{tokens.length}</strong> {tokens.length === 1 ? "token" : "tokens"}{unknown > 0 && <>, <strong>{unknown}</strong> unknown</>}</p>
        <div className="ai-scroll"><table className="ai-table"><caption>The same text, cut in three ways</caption><thead><tr><th scope="col">Cut into</th><th scope="col">Tokens</th><th scope="col">Unknown</th><th scope="col">Numbers to know</th></tr></thead><tbody>
          {Object.entries(WAYS).map(([key, name]) => <tr key={key}><th scope="row">{name}{key === way ? " (shown)" : ""}</th><td>{all[key].length}</td><td>{all[key].filter((token) => !token.known).length}</td><td>{{ chars: "about 160,000", words: "one per word", pieces: `${256 + LAB_JOINS}` }[key]}</td></tr>)}
        </tbody></table></div>
      </>}
      side={side({
        plain: <><p>A network can only calculate, so a text must first become numbers. The parts that get a number are called <b>tokens</b>.</p><p><b>Letters</b> are never unknown but make long rows. <b>Words</b> make short rows but fail on every new word. <b>Pieces</b> are in between: common words stay whole, rare ones fall apart. Most language models use pieces.</p></>,
        numbers: <><p>This is all that the network gets to see:</p><Numbers lines={[`[${ids.join(", ")}${tokens.length > ids.length ? ", …" : ""}]`]} /><p>{way === "pieces" ? "Numbers below 256 are single bytes (one letter is one to four bytes). From 256 on they are joined pieces." : "The size of such a number means nothing: 200 is not more than 100. The next sections deal with that."}</p></>,
        code: <Code>{{ chars: "const ids = [...text].map(\n  (letter) => letter.codePointAt(0)\n);", words: "const ids = text\n  .match(/\\p{L}+|[^\\s\\p{L}]/gu)\n  .map((word) =>\n    list.indexOf(word.toLowerCase())\n  ); // -1: unknown", pieces: "let ids = bytes(word);\nfor (const { a, b, id } of joins) {\n  ids = join(ids, a, b, id);\n}" }[way]}</Code>,
      })}
    />
  );
}
