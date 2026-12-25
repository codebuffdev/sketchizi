import ActivationSection from "./ActivationSection.jsx";
import LearnSection from "./LearnSection.jsx";
import NetworkSection from "./NetworkSection.jsx";
import NeuronSection from "./NeuronSection.jsx";
import TrainingSection from "./TrainingSection.jsx";
import WriteSection from "../../parts/WriteSection.jsx";
import { TASKS } from "./tasks.js";

const WRITE = {
  plain: "Write the five parts of a network yourself, in JavaScript.",
  example: "dL/dw₂",
  code: "The five functions together are a network: neuron → activation → loss → gradient → update, again and again.",
};
const SCREENS = { neuron: NeuronSection, activation: ActivationSection, network: NetworkSection, learn: LearnSection, training: TrainingSection, write: WriteSection };
export default function Chapter({ section, ...tools }) {
  const Screen = SCREENS[section] || NeuronSection;
  return <Screen {...tools} tasks={TASKS} words={WRITE} />;
}
