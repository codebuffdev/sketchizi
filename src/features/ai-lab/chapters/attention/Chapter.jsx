import WriteSection from "../../parts/WriteSection.jsx";
import AskSection from "./AskSection.jsx";
import LearnSection from "./LearnSection.jsx";
import LookSection from "./LookSection.jsx";
import MapSection from "./MapSection.jsx";
import { TASKS } from "./tasks.js";

const WRITE = {
  plain: "Write attention yourself, in JavaScript, in five small parts. The fourth one is all of it in one function.",
  example: "the 2nd share",
  code: "score, softmax and mix are the whole of attention. lookBack is what a model that writes text needs, and blame is how it learns where to look.",
};
const SCREENS = { look: LookSection, ask: AskSection, map: MapSection, learn: LearnSection, heads: LearnSection, write: WriteSection };
export default function Chapter({ section, ...tools }) {
  const Screen = SCREENS[section] || LookSection;
  return <Screen {...tools} section={section} tasks={TASKS} words={WRITE} />;
}
