import ActivationSection from "./ActivationSection.jsx";
import LearnSection from "./LearnSection.jsx";
import NetworkSection from "./NetworkSection.jsx";
import NeuronSection from "./NeuronSection.jsx";
import TrainingSection from "./TrainingSection.jsx";
import WriteSection from "./WriteSection.jsx";

const SCREENS = { neuron: NeuronSection, activation: ActivationSection, network: NetworkSection, learn: LearnSection, training: TrainingSection, write: WriteSection };
export default function Chapter({ section, ...tools }) {
  const Screen = SCREENS[section] || NeuronSection;
  return <Screen {...tools} />;
}
