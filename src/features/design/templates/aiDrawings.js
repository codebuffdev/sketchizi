// Drawings about AI: systems as boxes with arrows, and boards with a worked example. Pure.
import { card, system } from "./architectureDrawing.js";
import { board, names } from "./boardParts.js";

export const AI_SYSTEMS = {
  "rag": system("Ask your documents", "Find the right pieces first, then let the model answer from them", "search", "entry", [
    card("docs", 0, 0, "other", "file", "Your files", "Documents"),
    card("user", 0, 1, "other", "user", "Client", "Question"),
    card("model", 0, 2, "entry", "spark", "Language model", "Answer", "Names its sources"),
    card("split", 1, 0, "service", "split", "Prepare", "Cut in pieces", "With a little overlap"),
    card("search", 1, 1, "workload", "search", "Service", "Find the best 5", "By meaning and by word", "Only what they may see"),
    card("prompt", 1, 2, "workload", "file", "Prompt", "Question + pieces"),
    card("embed", 2, 0, "service", "gear", "Embedding model", "Text → numbers"),
    card("index", 2, 1, "storage", "database", "Vector index", "Pieces by meaning"),
  ], [["docs", "split"], ["split", "embed"], ["embed", "index"], ["user", "search"], ["search", "index"], ["search", "prompt"], ["prompt", "model"], ["model", "user"]]),
  "ai-agent": system("AI agent", "A model in a loop: decide, use a tool, look at the result, go on", "spark", "entry", [
    card("user", 0, 1, "other", "user", "Client", "Goal"),
    card("answer", 0, 2, "other", "file", "When done", "Result"),
    card("memory", 1, 0, "storage", "database", "Memory", "Notes so far", "Short, or it loses track"),
    card("agent", 1, 1, "entry", "spark", "Language model", "What is next?", "Again until it is done"),
    card("limits", 1, 2, "access", "shield", "After each step", "Done, or too much?", "Steps, money, time"),
    card("search", 2, 0, "service", "search", "Tool", "Search"),
    card("code", 2, 1, "service", "gear", "Tool", "Run code", "In a closed box"),
    card("apps", 2, 2, "service", "server", "Tool", "Your apps", "Least rights it needs"),
  ], [["user", "agent"], ["agent", "memory"], ["agent", "limits"], ["agent", "search"], ["agent", "code"], ["agent", "apps"], ["limits", "answer"]]),
  "agent-team": system("Team of agents", "One plans and hands out, the others each do one thing", "split", "service", [
    card("user", 0, 1, "other", "user", "Client", "Big task"),
    card("result", 0, 2, "other", "file", "When it is good", "Result"),
    card("notes", 1, 0, "storage", "file", "Shared", "Plan and findings"),
    card("lead", 1, 1, "entry", "spark", "Lead agent", "Plan, hand out", "Clear task, clear answer"),
    card("review", 1, 2, "access", "shield", "Reviewer", "Is it right?", "Fresh eyes, own prompt"),
    card("research", 2, 0, "workload", "search", "Agent", "Look things up"),
    card("write", 2, 1, "workload", "file", "Agent", "Write"),
    card("check", 2, 2, "workload", "gear", "Agent", "Run the tests"),
  ], [["user", "lead"], ["lead", "notes"], ["lead", "research"], ["lead", "write"], ["lead", "check"], ["lead", "review"], ["review", "result"]]),
  "prompt-router": system("Prompt router", "Easy questions go to a small model, hard ones to a large one", "split", "workload", [
    card("user", 0, 0, "other", "user", "Client", "Message"),
    card("guard", 0, 1, "access", "shield", "Check", "Allowed?", "Length, private data"),
    card("examples", 1, 0, "storage", "file", "Examples", "What goes where"),
    card("router", 1, 1, "workload", "split", "Small, fast model", "Which kind?", "Answers with one word"),
    card("log", 1, 2, "storage", "database", "Log", "Choice, cost", "Shows wrong turns"),
    card("small", 2, 0, "entry", "spark", "Easy", "Small model"),
    card("large", 2, 1, "entry", "spark", "Hard", "Large model"),
    card("human", 2, 2, "other", "user", "Not sure", "A person"),
  ], [["user", "guard"], ["guard", "router"], ["examples", "router"], ["router", "log", true], ["router", "small"], ["router", "large"], ["router", "human", true]]),
  "draft-and-check": system("Draft and check", "One model writes, another one judges, until it is good enough", "shield", "storage", [
    card("task", 0, 1, "other", "user", "Client", "Task"),
    card("rules", 1, 0, "config", "file", "Written down", "What is good?", "Yes or no questions"),
    card("writer", 1, 1, "entry", "spark", "Model", "Writer"),
    card("rounds", 1, 2, "access", "stop", "Limit", "At most 3 rounds", "Then ask a person"),
    card("done", 2, 0, "storage", "file", "All yes", "Result"),
    card("judge", 2, 1, "workload", "shield", "Model or test", "Judge"),
    card("notes", 2, 2, "service", "chat", "Some no", "What to change"),
  ], [["task", "writer"], ["writer", "judge"], ["rules", "judge"], ["judge", "done"], ["judge", "notes"], ["notes", "rounds"], ["rounds", "writer"]]),
  "llm-gateway": system("Models in production", "One door to all models: checks, limits, logs", "server", "workload", [
    card("apps", 0, 0, "other", "server", "Clients", "Your apps"),
    card("gateway", 0, 1, "entry", "nginx", "Gateway", "One address", "Keeps the model keys"),
    card("budget", 0, 2, "config", "money", "Limits", "Budget per team"),
    card("cache", 1, 0, "config", "redis", "Cache", "Same question again"),
    card("checks", 1, 1, "access", "shield", "Before and after", "Checks", "Private data, attacks"),
    card("log", 1, 2, "storage", "database", "Log", "Prompt, answer, cost"),
    card("first", 2, 0, "service", "spark", "Provider A", "First choice"),
    card("second", 2, 1, "service", "spark", "Provider B", "When A is down"),
    card("scores", 2, 2, "workload", "chart", "Each day", "Score a sample", "Gets worse? You see it"),
  ], [["apps", "gateway"], ["gateway", "budget"], ["gateway", "checks"], ["checks", "cache"], ["checks", "log"], ["checks", "first"], ["checks", "second", true], ["log", "scores"]]),
  "train-a-model": system("Train a model", "From raw data to a model in use, and round again", "gear", "config", [
    card("raw", 0, 0, "other", "database", "Source", "Raw data"),
    card("clean", 0, 1, "service", "gear", "Prepare", "Clean, label", "Most of the work"),
    card("split", 0, 2, "service", "split", "Split", "Train and test", "Never mix the two"),
    card("registry", 1, 0, "storage", "file", "Registry", "Model, version 7", "With its data and code"),
    card("test", 1, 1, "access", "shield", "Test", "Better than now?"),
    card("train", 1, 2, "workload", "gear", "GPUs", "Train", "Try some settings"),
    card("serve", 2, 0, "entry", "server", "Service", "Predictions", "First to 5% of users"),
    card("watch", 2, 1, "workload", "chart", "Monitor", "Still right?", "The world changes"),
    card("again", 2, 2, "other", "database", "New data", "Next round"),
  ], [["raw", "clean"], ["clean", "split"], ["split", "train"], ["split", "test", true], ["train", "test"], ["test", "registry"], ["registry", "serve"], ["serve", "watch"], ["watch", "again"]]),
  "mcp": system("Tools with one plug (MCP)", "Every app with a model can use every tool that speaks the same language", "key", "entry", [
    card("user", 0, 0, "other", "user", "You", "Request"),
    card("host", 0, 1, "entry", "server", "App", "Host", "Asks you before it acts"),
    card("model", 0, 2, "entry", "spark", "Language model", "Picks a tool", "Never runs it itself"),
    card("files", 1, 0, "service", "key", "MCP server", "Files", "One folder only"),
    card("calendar", 1, 1, "service", "key", "MCP server", "Calendar", "With your sign-in"),
    card("data", 1, 2, "service", "key", "MCP server", "Database", "Read only"),
    card("disk", 2, 0, "storage", "file", "On your computer", "Disk"),
    card("api", 2, 1, "workload", "globe", "On the internet", "Calendar API"),
    card("db", 2, 2, "storage", "postgres", "In your network", "Orders"),
  ], [["user", "host"], ["host", "model"], ["host", "files"], ["host", "calendar"], ["host", "data"], ["files", "disk"], ["calendar", "api"], ["data", "db"]]),
  "prompt-chain": system("Prompt chain", "One big job as small steps, with a check in between", "queue", "workload", [
    card("notes", 0, 0, "other", "file", "Input", "Your notes"),
    card("outline", 0, 1, "entry", "spark", "Step 1", "Outline"),
    card("gate", 0, 2, "access", "shield", "Plain code", "All points in it?", "Cheap to check here"),
    card("stop", 1, 0, "other", "stop", "No", "Stop and say why"),
    card("translate", 1, 1, "entry", "spark", "Step 3", "Translate"),
    card("write", 1, 2, "entry", "spark", "Yes: step 2", "Write the text"),
    card("result", 2, 0, "storage", "file", "Output", "Result"),
    card("facts", 2, 1, "access", "shield", "Step 4", "Check the facts", "Against your notes"),
    card("log", 2, 2, "config", "database", "Log", "Each step apart", "Shows which one fails"),
  ], [["notes", "outline"], ["outline", "gate"], ["gate", "write"], ["gate", "stop", true], ["write", "translate"], ["translate", "facts"], ["facts", "result"], ["facts", "log", true]]),
  "chatbot-memory": system("Chatbot that remembers", "The model forgets everything: you send what matters each time", "chat", "service", [
    card("user", 0, 1, "other", "user", "Client", "Message"),
    card("history", 1, 0, "config", "chat", "This chat", "Last 20 messages"),
    card("build", 1, 1, "workload", "server", "Service", "Build the prompt", "Rules, facts, chat, message"),
    card("facts", 1, 2, "storage", "database", "About you", "Facts", "Lives in Oslo, no meat"),
    card("summary", 2, 0, "service", "file", "Older ones", "Short summary"),
    card("model", 2, 1, "entry", "spark", "Language model", "Answer"),
    card("keep", 2, 2, "access", "shield", "Afterwards", "Worth keeping?", "You can see and delete it"),
  ], [["user", "build"], ["summary", "history"], ["history", "build"], ["facts", "build"], ["build", "model"], ["model", "keep"], ["keep", "facts"]]),
  "prompt-tests": system("Test your prompts", "Treat a prompt like code: same questions, compare the score", "chart", "storage", [
    card("prompt", 0, 0, "entry", "spark", "Changed", "New prompt"),
    card("cases", 0, 1, "storage", "file", "Test set", "50 real questions", "Each with a good answer"),
    card("fails", 0, 2, "access", "chat", "From users", "What went wrong", "Becomes a new question"),
    card("now", 1, 0, "other", "file", "In use now", "Score: 82%"),
    card("run", 1, 1, "workload", "gear", "On each change", "Run all"),
    card("cost", 1, 2, "config", "money", "Also measure", "Cost and time"),
    card("ship", 2, 0, "storage", "server", "Better", "Ship it"),
    card("score", 2, 1, "workload", "chart", "Score", "Right or wrong?", "Code, model or person"),
    card("look", 2, 2, "access", "search", "Worse", "Read those answers"),
  ], [["prompt", "run"], ["fails", "cases"], ["cases", "run"], ["now", "run"], ["run", "cost", true], ["run", "score"], ["score", "ship"], ["score", "look"]]),
  "voice-assistant": system("Voice assistant", "Listen, think, speak, all in about a second", "bell", "config", [
    card("mic", 0, 0, "other", "user", "Microphone", "You speak"),
    card("listen", 0, 1, "service", "gear", "Speech model", "Speech → text", "While you still talk"),
    card("turn", 0, 2, "config", "stop", "Turn detector", "Finished talking?", "Too early is rude"),
    card("data", 1, 0, "storage", "database", "Your systems", "Orders, calendar"),
    card("tools", 1, 1, "workload", "server", "Tools", "Look up, book"),
    card("model", 1, 2, "entry", "spark", "Language model", "Short answer", "Sentence by sentence"),
    card("stop", 2, 0, "access", "stop", "You interrupt", "Stop at once"),
    card("speaker", 2, 1, "other", "bell", "Speaker", "You hear it"),
    card("speak", 2, 2, "service", "gear", "Voice model", "Text → speech", "Starts with sentence 1"),
  ], [["mic", "listen"], ["listen", "turn"], ["turn", "model"], ["model", "tools", true], ["tools", "data"], ["model", "speak"], ["speak", "speaker"], ["speaker", "stop", true]]),
};

export const AI_BOARDS = {
  "neural-network": board("Neural network", "Numbers go in on the left, a decision comes out on the right", [
    ["Each line has a weight. A node adds up", "number × weight and bends the result."],
    ["Guess, measure how wrong it was, move each", "weight a little the right way. Repeat."],
    ["Perfect on known data, bad on new data?", "It learned by heart: more data, smaller net."],
  ], ({ graph, centre, text }) => {
    const layers = [[3, 120, "workload", "in"], [4, 260, "service", "hidden"], [4, 400, "service", "hidden"], [2, 540, "storage", "out"]];
    const nodes = {}, links = [];
    layers.forEach(([count, x, tone, name], layer) => {
      for (let index = 0; index < count; index += 1) {
        nodes[`${layer}${index}`] = [x, 320 + (index - (count - 1) / 2) * 88, tone, ""];
        if (layer === 3) text(x + 32, 308 + (index - 0.5) * 88, ["cat", "dog"][index], tone);
        if (layer) for (let from = 0; from < layers[layer - 1][0]; from += 1) links.push([`${layer - 1}${from}`, `${layer}${index}`]);
      }
      centre(x, 520, name, tone);
    });
    graph(nodes, links, 46);
  }, names("What it does", "How it learns", "Watch out")),
  "inside-llm": board("Inside a language model", "It guesses the next piece of text, over and over", [
    ["Each word looks at the ones before it and", "takes what matters: \"it\" finds \"cat\"."],
    ["Low temperature: nearly always the top one.", "High: more variety, more mistakes."],
    ["It knows what is likely, not what is true.", "Give it sources, and check."],
  ], ({ row, text, box, arrow }) => {
    row(80, 126, ["The", "cat", "sat", "on", "the"], {}, 84);
    text(510, 150, "tokens", undefined, 16);
    arrow([[287, 208], [287, 226]]); box(80, 230, 414, 42, "each token becomes a list of numbers", "workload", 16);
    arrow([[287, 274], [287, 292]]); box(80, 296, 414, 42, "attention: look at the words before", "entry", 16); box(80, 344, 414, 42, "a small network for each word", "entry", 16);
    text(510, 330, "× many\nlayers", "entry", 16);
    arrow([[287, 388], [287, 406]]);
    [["mat", 62], ["sofa", 21], ["roof", 9]].forEach(([word, share], index) => { text(80, 418 + index * 42, word, index ? undefined : "storage"); box(150, 412 + index * 42, share * 4.4, 32, "", index ? "other" : "storage"); text(162 + share * 4.4, 418 + index * 42, `${share}%`, index ? undefined : "storage", 16); });
  }, names("Attention", "Choosing the word", "Watch out")),
  "embeddings": board("Meaning as numbers", "Things that are alike lie close together (embeddings)", [
    ["A model turns text or a picture into a long", "list of numbers: a place on a map."],
    ["Search by meaning, find doubles, group,", "suggest what is similar."],
    ["Same model for all, or the maps differ.", "Names and codes: search by word as well."],
  ], ({ graph, text, box, arrow }) => {
    box(80, 126, 512, 420, "");
    const points = [["dog", 170, 210, "storage"], ["cat", 250, 180, "storage"], ["wolf", 140, 290, "storage"], ["pizza", 420, 190, "config"], ["bread", 500, 240, "config"], ["soup", 440, 280, "config"], ["car", 330, 450, "workload"], ["bus", 420, 490, "workload"], ["bike", 460, 410, "workload"]];
    graph(Object.fromEntries([...points, ["puppy", 226, 262, "access"]].map(([name, x, y, tone]) => [name, [x, y, tone, ""]])), [], 18);
    points.forEach(([name, x, y, tone]) => text(x + 15, y - 11, name, tone, 16));
    text(241, 254, "puppy?", "access"); arrow([[218, 253], [181, 219]], "access", true); arrow([[229, 249], [246, 193]], "access", true);
  }, names("What it is", "What you can do", "Watch out")),
  "confusion-matrix": board("How good is it?", "A spam filter and 100 mails, 10 of them spam", [
    ["Precision: it says spam, is it? 8 of 12, 67%.", "Recall: all spam found? 8 of 10, 80%."],
    ["Precision when a false alarm hurts (mail).", "Recall when a miss hurts (illness)."],
    ["Accuracy: 94%. Sounds good, but never", "saying \"spam\" already gives 90%."],
  ], ({ box, centre, text }) => {
    centre(290, 136, "it says: spam", "workload"); centre(470, 136, "it says: fine", "workload");
    text(80, 208, "is spam", "entry"); text(80, 348, "is fine", "entry");
    [["8", "found", 0, 0, "storage"], ["2", "missed", 1, 0, "access"], ["4", "false alarm", 0, 1, "access"], ["86", "left alone", 1, 1, "storage"]].forEach(([count, what, x, y, tone]) => {
      box(205 + x * 180, 160 + y * 140, 170, 130, "", tone); centre(290 + x * 180, 212 + y * 140, count, tone, 34); centre(290 + x * 180, 258 + y * 140, what, tone, 16);
    });
    centre(290, 462, "8 of 12 are spam", "workload", 16); centre(470, 462, "88 left alone", undefined, 16);
    centre(335, 520, "right: 8 + 86 = 94 of 100", "storage", 22);
  }, names("Two questions", "Which one matters?", "Watch out")),
  "prompt-or-training": board("Prompt, documents or training?", "Try them from top to bottom", [
    ["A clear prompt with examples. It costs", "nothing and works the same day."],
    ["Write down 20 questions with good answers.", "Without them you only guess."],
    ["Training teaches a manner, not facts.", "Facts change: keep them in documents."],
  ], ({ box, text, arrow }) => [["does the wrong thing", "Clearer prompt", "free", "workload"], ["wrong form or tone", "Show examples", "free", "workload"], ["does not know your facts", "Your documents", "days", "storage"], ["has to do something", "Tools", "days", "service"],
    ["still not your manner", "Train it further", "weeks", "config"], ["too slow, too dear", "Smaller model", "weeks", "access"]].forEach(([need, fix, cost, tone], index) => {
    const y = 126 + index * 72;
    text(80, y + 18, need, undefined, 16); arrow([[270, y + 30], [302, y + 30]], tone); box(310, y, 180, 60, fix, tone, 18); text(506, y + 18, cost, tone, 16);
  }), names("Start with", "First of all", "Watch out")),
};
