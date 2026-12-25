// What the lab can train. Each has createRun(settings), train(run, steps) and snapshot(run).
import * as attention from "./attentionTraining.js";
import * as network from "./training.js";
import * as words from "./wordTraining.js";

export const ENGINES = Object.freeze({ network, words, attention });
