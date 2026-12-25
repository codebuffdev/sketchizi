import WriteSection from "../../parts/WriteSection.jsx";
import CutSection from "./CutSection.jsx";
import MeaningSection from "./MeaningSection.jsx";
import NearSection from "./NearSection.jsx";
import PiecesSection from "./PiecesSection.jsx";
import VectorSection from "./VectorSection.jsx";
import { TASKS } from "./tasks.js";

const WRITE = {
  plain: "Write five parts of this chapter yourself, in JavaScript: two for cutting a text, three for learning what words mean.",
  example: "the 2nd chance",
  code: "count and join, again and again, learn the word pieces. softmax and gradient train the embeddings, and similarity compares them.",
};
const SCREENS = { cut: CutSection, pieces: PiecesSection, vector: VectorSection, meaning: MeaningSection, near: NearSection, write: WriteSection };
export default function Chapter({ section, ...tools }) {
  const Screen = SCREENS[section] || CutSection;
  return <Screen {...tools} tasks={TASKS} words={WRITE} />;
}
