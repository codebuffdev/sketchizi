// Our own rules for mistakes in how a sentence is built: "Hardly I had", "Neither … nor his employees was", "If I would
// have". Like those in extraRules.js they stay quiet when in doubt. Same shape: `[pattern, handler(match, line)]`.
import { BASE_OF_PARTICIPLE, BASE_OF_PAST, BASE_OF_S, PLURALS, SINGULARS, VERBS, ingForm } from "./verbForms.js";

export const SENTENCE_RULES = [];
const rule = (pattern, handler) => SENTENCE_RULES.push([new RegExp(pattern, "dgi"), handler]);
const words = (text) => new Set(text.split(" "));
const lower = (text) => text.toLowerCase();

const START = "(?:^\\s*(?:[-*•]\\s+)?|[.!?;:)][\"”’']?\\s+)[\"“‘']?";
const PRONOUN = "I|you|he|she|it|we|they";
const DET = "the|my|his|her|our|their|your|this|that|these|those";
const SUBJECT = `(?:${PRONOUN}|(?:${DET})\\s+[a-z]+)`;
const HELPER = "had|have|has|was|were|is|are|am|can|could|will|would|should|did|does|do";
const isThird = (subject) => /^(?:he|she|it)$/i.test(subject) || (/\s/.test(subject) && numberOf(subject) === "one");

/* ---- one or many? ---- */
const NOT_PLURAL = words("news always perhaps series species physics mathematics maths politics economics gymnastics athletics ethics measles diabetes sometimes besides gas lens atlas canvas chaos christmas means headquarters whereas afterwards towards yours ours hers theirs does goes kubernetes alias bias pancreas");
const UNSURE = words("people police staff team family crew committee government public majority minority rest couple pair group lot half data media criteria youth press audience crowd board class number variety range percent sheep fish deer cattle aircraft poor rich old young blind deaf dead sick wounded injured unemployed homeless accused elderly british english french chinese japanese dutch irish spanish swiss council army band company cast jury faculty management both all some most many few several none others own latter former two three four five six more less same");
const MANY = words("children men women feet teeth mice geese people police employees");
/** "one", "many", or "" when it cannot be told, from the last word of "the old manager". */
function numberOf(phrase) {
  const parts = phrase.trim().split(/\s+/), last = parts.at(-1), word = lower(last), first = lower(parts[0]);
  if (MANY.has(word) || SINGULARS.has(word)) return "many";
  if (UNSURE.has(word)) return "";
  if (/^(?:these|those)$/.test(first)) return "many";
  if (parts.length > 1 && /^(?:a|an|this|that|each|every)$/.test(first)) return "one";
  if (/^[A-Z]/.test(last) && parts.length === 1) return "";
  if (PLURALS.has(word)) return "one";
  if (/^[a-z]{2,}[^siu'’]s$/.test(word) && !NOT_PLURAL.has(word)) return "many";
  return parts.length > 1 && /^(?:the|my|his|her|our|their|your)$/.test(first) && !/(?:s|ed|ing|ly)$/.test(word) ? "one" : "";
}
const TO_MANY = { is: "are", was: "were", has: "have", "isn't": "aren't", "wasn't": "weren't", "hasn't": "haven't" };
const TO_ONE = Object.fromEntries(Object.entries(TO_MANY).map(([one, many]) => [many, one]));
const BE = "((?:is|was|has|are|were|have)(?:n['’]t)?)";
/** The verb made to match, or null when it does already. */
const agreeing = (verb, number) => (number === "one" ? TO_ONE : number === "many" ? TO_MANY : {})[lower(verb).replace("’", "'")] || null;

/* ---- "Hardly I had reached", "No sooner he entered", "Rarely she goes" ---- */
const FIRST = "In front of the sentence, this word turns the verb around: “Hardly had I …”, “Never have I …”.";
function turned(subject, verb) {
  const word = lower(verb);
  if (new RegExp(`^(?:${HELPER})$`).test(word)) return `${word} ${/^I$/i.test(subject) ? "I" : subject}`;
  if (BASE_OF_S.has(word) && isThird(subject)) return `does ${subject} ${BASE_OF_S.get(word)}`;
  const base = BASE_OF_PAST.get(word);
  if (base && base !== word) return `did ${subject} ${base}`;
  return VERBS.has(word) && /^(?:I|you|we|they)$/i.test(subject) ? `do ${subject} ${word}` : null;
}
const turn = (m) => { const text = turned(m[1], m[2]); return text ? [[1, 2], text.replace(/^(\w+) (The|My|His|Her|Our|Their|Your)\b/, (all, a, b) => `${a} ${lower(b)}`), FIRST] : null; };
rule(`${START}(?:hardly|scarcely|barely|no\\s+sooner|never(?:\\s+before)?|rarely|seldom|not\\s+once|at\\s+no\\s+time|in\\s+no\\s+way|under\\s+no\\s+circumstances|on\\s+no\\s+account|only\\s+then|nowhere)\\s+(${SUBJECT})\\s+([a-z]+)\\b`, turn);
rule(`\\bno\\s+sooner\\s+([A-Z][a-z]+|(?:${DET})\\s+[a-z]+\\s+[a-z]+)\\s+(had)\\b`, (m) => (/^(?:had|did|do|does|has|have|was|is)\\b/i.test(m[1]) ? null : turn(m)));
rule(`${START}little\\s+(I|he|she|we|they|you)\\s+(knew|knows|realized|realised|thought|suspected|expected|know|realize|realise)\\b`, turn);
// "Not only she but also her brother was" is right: only when "but" starts a statement of its own.
rule(`${START}not\\s+only\\s+(${SUBJECT})\\s+([a-z]+)\\b(?=[^.!?]*\\bbut\\s+(?:also\\s+)?(?:${PRONOUN})\\b)`, turn);
rule("\\bno\\s+sooner\\s+[^.!?]*?\\b(when)\\b", (m) => (/\bthan\b/i.test(m[0]) ? null : [1, "than", "“No sooner” goes with “than”."]));
rule("\\b(?:hardly|scarcely|barely)\\s+(?:had|(?:[a-z]+\\s+){1,2}had)\\s+[^.!?]*?([a-z]+)\\s+(than)\\b", (m, line) => (/\bwhen\b/i.test(line.slice(m.index)) || /(?:er|more|less|worse|other|rather)$/i.test(m[1]) ? null : [2, "when", "“Hardly” goes with “when”."]));

/* ---- "Neither the manager nor his employees was", "the book, along with …, were" ---- */
rule(`\\b(?:neither|either)\\s+(?!of\\b)(?:[\\w'’-]+\\s+){1,4}?(?:nor|or)\\s+((?:(?:${DET}|an?)\\s+)?(?:[a-z-]+\\s+)?[a-z]+)\\s+${BE}\\b`, (m, line) => {
  if (/\b(?:if|though|wish|did|do|does)\b[^.!?]*$/i.test(line.slice(0, m.index)) || /\b(?:is|are|was|were|that|who|which|nor|or)\b/i.test(m[1])) return null;
  const verb = agreeing(m[2], numberOf(m[1]));
  return verb ? [2, verb, "With “or” and “nor”, the verb matches the nearest one."] : null;
});
rule(`${START}((?:${DET}|an?|every|each)\\s+(?:[a-z-]+\\s+)?[a-z]+)(?:\\s+of\\s+(?:(?:${DET})\\s+)?[a-z]+)?,?\\s+(?:along\\s+with|together\\s+with|as\\s+well\\s+as|in\\s+addition\\s+to|accompanied\\s+by)\\s+((?:[\\w'’-]+\\s+){0,5}?[\\w'’-]+),?\\s+${BE}\\b`, (m) => {
  if (/\b(?:who|that|which|and|but|when|if|is|are|was|were|has|have|had)\b/i.test(m[2])) return null;
  const verb = agreeing(m[3], numberOf(m[1]));
  return verb ? [3, verb, `What is added with “along with” does not count: the verb matches “${lower(m[1])}”.`] : null;
});
rule(`${START}(?:the|its|their|his|her|my|our|your)\\s+(?:quality|price|cost|colou?r|size|purpose|aim|importance|impact|value|performance|behaviou?r|status|condition|nature|structure|list|speed|result|level|cause|effect|length|weight|use|success|beauty|safety|design|name|title)\\s+of\\s+(?:(?:all|most|some)\\s+)?(?:(?:${DET})\\s+)?(?:[a-z]+\\s+)?([a-z]+)\\s+(are|were|have|aren['’]t|weren['’]t|haven['’]t)\\b`, (m) => (numberOf(m[1]) === "many" ? [2, agreeing(m[2], "one"), "The verb goes with the first noun, which is one thing."] : null));
rule("\\bthe\\s+(?:total\\s+)?number\\s+of\\s+(?:[a-z-]+\\s+){0,2}?([a-z]+)\\s+(are|were|have)\\b", (m) => (numberOf(m[1]) === "many" && !/\b(?:that|who|which|and)\b/i.test(m[0]) ? [2, agreeing(m[2], "one"), "“The number of …” is one number."] : null));
rule(START + "a\\s+(?:large\\s+|great\\s+|small\\s+|good\\s+)?number\\s+of\\s+(?:[a-z-]+\\s+)?([a-z]+)\\s+(is|was|has)\\b", (m) => (numberOf(m[1]) === "many" ? [2, agreeing(m[2], "many"), "“A number of …” means several."] : null));
rule("\\bmany\\s+an?\\s+[a-z]+\\s+(are|were|have)\\b", (m) => [1, agreeing(m[1], "one"), "“Many a …” counts as one."]);

/* ---- "one of those people who always speaks" ---- */
rule("\\bone\\s+of\\s+(?:those|these)\\s+(?:[a-z]+\\s+)?([a-z]+)\\s+(?:who|that|which)\\s+(?:(?:always|never|often|usually|sometimes|really|just|only|still)\\s+)?([a-z]+)\\b", (m, line) => {
  if (/\bonly\s+$/i.test(line.slice(0, m.index)) || numberOf(m[1]) !== "many") return null;
  const word = lower(m[2]), verb = TO_MANY[word] || BASE_OF_S.get(word);
  return verb ? [2, verb, `“Who” stands for “${lower(m[1])}”: use the plural.`] : null;
});
rule(`\\bone\\s+of\\s+(?:${DET})\\s+(?:most\\s+[a-z]+|best|worst|[a-z]+est)\\s+(${[...PLURALS.keys()].join("|")})\\b(?=\\s*(?:$|[.,!?;])|\\s+(?:in|of|on|at|is|was|i|we|he|she|they|that|who|ever|to|for|from)\\b)`, (m) => (/\b(?:honest|modest|rest|test|guest|interest|forest|west|nest)\s+\w+$/i.test(m[0]) ? null : [1, PLURALS.get(lower(m[1])), "“One of” several: use the plural."]));

/* ---- "If I would have studied", "By the time we will reach", "I would rather you don't", "high time we leave" ---- */
rule(`\\bif\\s+(?:${SUBJECT})\\s+(would(?:\\s+have|['’]ve))\\s+(?:not\\s+|never\\s+|only\\s+)?([a-z]+)\\b`, (m, line) => {
  if (/\b(?:wonder\w*|know|knew|ask\w*|see|sure|doubt\w*|question|tell|as)\s+$/i.test(line.slice(0, m.index)) || !(BASE_OF_PARTICIPLE.has(lower(m[2])) || /ed$/i.test(m[2]))) return null;
  return /\b(?:would|could|might|wouldn['’]t|couldn['’]t)\b/i.test(line.slice(0, m.index) + line.slice(m.index + m[0].length)) ? [1, "had", "After “if”, use “had”. “Would have” is for the other half."] : null;
});
rule("\\bif\\s+I\\s+(was)\\s+(?:you|him|her|them)\\b(?!\\s+[a-z]+ing)", () => [1, "were", "For something that is not so: “if I were”."]);
rule(`\\b(?:by\\s+the\\s+time|the\\s+moment|the\\s+next\\s+time)\\s+(${SUBJECT})\\s+(will)\\s+([a-z]+)\\b`, (m) => {
  const word = lower(m[3]), third = isThird(m[1]);
  if (word === "have") return [[2, 3], third ? "has" : "have", "After “by the time”, no “will”."];
  if (word === "be") return [[2, 3], /^I$/i.test(m[1]) ? "am" : third ? "is" : "are", "After “by the time”, no “will”."];
  return VERBS.has(word) ? [[2, 3], third ? VERBS.get(word).s : word, "After “by the time”, no “will”."] : null;
});
const RATHER = "“Would rather” somebody else did something: use the past.";
rule(`\\b(?:would|['’]d)\\s+(?:much\\s+)?rather\\s+(?:that\\s+)?(?:${SUBJECT})\\s+(don['’]t|doesn['’]t|do\\s+not|does\\s+not|won['’]t|will\\s+not)\\s+[a-z]+\\b`, (m) => [1, /n['’]t$/i.test(m[1]) ? "didn't" : "did not", RATHER]);
rule(`\\b(?:would|['’]d)\\s+(?:much\\s+)?rather\\s+(?:that\\s+)?(?:he|she|it|(?:${DET})\\s+[a-z]+)\\s+([a-z]+)\\b`, (m) => { const base = BASE_OF_S.get(lower(m[1])); return base && base !== "be" ? [1, VERBS.get(base).past, RATHER] : base === "be" ? [1, "were", RATHER] : null; });
rule("\\b(?:would|['’]d)\\s+rather\\s+(to\\s+([a-z]+))\\b", (m) => (VERBS.has(lower(m[2])) ? [1, m[2], "After “would rather”, no “to”."] : null));
rule("\\b(?:high|about)\\s+time\\s+(?:that\\s+)?(I|you|he|she|it|we|they)\\s+([a-z]+)\\b", (m) => { const word = lower(m[2]), base = BASE_OF_S.get(word) || (VERBS.has(word) ? word : null); return !base || BASE_OF_PAST.has(word) ? null : [2, base === "be" ? "were" : VERBS.get(base).past, "After “high time”, use the past."]; });
rule("\\b(?:I|we|they|he|she)\\s+wish(?:es)?\\s+(?:that\\s+)?(?:I|you|he|she|it|we|they)\\s+([a-z]+)\\b", (m) => { const word = lower(m[1]), base = BASE_OF_S.get(word) || (VERBS.has(word) ? word : null), other = { can: "could", will: "would", am: "were", are: "were", is: "were" }[word]; return other || (base && base !== "be" && !BASE_OF_PAST.has(word)) ? [1, other || VERBS.get(base).past, "After “wish”, use the past: it is not so now."] : null; });

/* ---- two words for one job: "unless you don't", "although … but", "because … so" ---- */
rule(`\\bunless\\s+(${SUBJECT})\\s+((?:do|does)(?:\\s+not|n['’]t)\\s+([a-z]+))\\b`, (m, line) => (/\b(?:will|won['’]t|cannot|can['’]t)\b/i.test(line) && VERBS.has(lower(m[3])) && !/^(?:want|need|like|love|mind|care|have|believe)$/i.test(m[3]) ? [2, isThird(m[1]) ? VERBS.get(lower(m[3])).s : m[3], "“Unless” already means “if not”."] : null));
rule(`\\buntil\\s+(${SUBJECT})\\s+((?:do|does)(?:\\s+not|n['’]t)\\s+([a-z]+))\\b(?!\\s+(?:anymore|any\\s+more|want|need))`, (m) => (VERBS.has(lower(m[3])) && !/^(?:want|need|like|have|care)$/i.test(m[3]) ? [2, isThird(m[1]) ? VERBS.get(lower(m[3])).s : m[3], "“Until” needs no “not”."] : null));
rule(`${START}(?:although|though|even\\s+though)\\s+[^,.!?;:()]{3,80}(,\\s+but)\\s+(?!also|not|rather|for|with|in|on|as|then|when|if)`, () => [1, ",", "“Although” and “but” do the same job: one is enough."]);
rule(`${START}because\\s+[^,.!?;:()]{3,80}(,\\s+so)\\s+(?:${SUBJECT})\\b`, () => [1, ",", "“Because” and “so” do the same job: one is enough."]);
rule("\\bthe\\s+reason\\b[^,.!?;]{0,60}?\\s(?:is|was)\\s+(because)\\b(?!\\s+of)", () => [1, "that", "“The reason is that …”: “because” says it twice."]);

/* ---- "had better to", "made me to", "mind to open", "denied to" ---- */
const VERB_AFTER = (group, change, message, not = /^$/) => (m) => { const base = lower(m[group + 1]); return VERBS.has(base) && !not.test(base) ? [group, change(base), message] : null; };
const plain = (base) => base, inOf = (word) => (base) => `${word} ${ingForm(base)}`;
rule("\\b(?:had|['’]d)\\s+better\\s+(to\\s+([a-z]+))\\b", VERB_AFTER(1, plain, "After “had better”, no “to”."));
rule("\\b(?:make|makes|made)\\s+(?:me|him|her|us|them|you)\\s+(to\\s+([a-z]+))\\b", VERB_AFTER(1, plain, "You make someone do it, without “to”.", /^(?:sell|order|last|use|help|give|show|match|be)$/));
rule("\\b(?:let|lets)\\s+(?:me|him|her|us|them)\\s+(to\\s+([a-z]+))\\b", VERB_AFTER(1, plain, "You let someone do it, without “to”."));
rule("\\b(?:would|do)\\s+you\\s+mind\\s+(to\\s+([a-z]+))\\b", VERB_AFTER(1, ingForm, "After “mind”, use the “-ing” form."));
rule("\\b(?:can['’]t|cannot|couldn['’]t|could\\s+not)\\s+help\\s+(to\\s+([a-z]+))\\b", VERB_AFTER(1, ingForm, "After “can’t help”, use the “-ing” form."));
rule("\\bcapable\\s+(to\\s+([a-z]+))\\b", VERB_AFTER(1, inOf("of"), "You are capable “of” doing something."));
rule("\\bsucceed(?:s|ed)?\\s+(to\\s+([a-z]+))\\b", VERB_AFTER(1, inOf("in"), "You succeed “in” doing something."));
rule("\\bprevent(?:s|ed)?\\s+(?:me|him|her|us|them|you|it|people)\\s+(to\\s+([a-z]+))\\b", VERB_AFTER(1, inOf("from"), "You prevent someone “from” doing something."));
rule("\\b(?:I|he|she|we|they|you)\\s+(denied)\\s+to\\s+([a-z]+)\\b", (m) => (VERBS.has(lower(m[2])) ? [1, "refused", "You refuse to do something; you deny that you did it."] : null));
rule("\\b(?:have|has|had|['’]ve)\\s+been\\s+(knowing|believing|owning)\\b", (m) => { const base = { knowing: "know", believing: "believe", owning: "own" }[lower(m[1])]; return base ? [1, VERBS.get(base)?.participle || `${base}ed`, "This verb is not used with “-ing” here."] : null; });

/* ---- "too weak that", "between you and I", "He is late, isn't it?", "I am student" ---- */
rule(`\\b(?:am|is|are|was|were|['’]m|['’]s|['’]re)\\s+(too)\\s+[a-z]+\\s+that\\s+(?:${SUBJECT})\\s+(?:can['’]t|cannot|can\\s+not|couldn['’]t|could\\s+not|didn['’]t|did\\s+not|could\\s+(?:hardly|barely))\\b`, () => [1, "so", "“So … that”, or “too … to”."]);
rule("\\bbetween\\s+(?:you|him|her|them|us)\\s+and\\s+(I|he|she|they|we)\\b(?=\\s*(?:$|[.,!?;]))", (m) => [1, { i: "me", he: "him", she: "her", they: "them", we: "us" }[lower(m[1])], "After “between”: “you and me”."]);
rule(`${START}(I|you|he|she|we|they)\\s+([a-z]+)\\s+([^.!?;:]*?),\\s*(isn['’]t\\s+it)\\s*\\?`, (m) => {
  const who = lower(m[1]) === "i" ? "I" : lower(m[1]), word = lower(m[2]);
  if (/\b(?:not|never|hardly|and|but)\b|&|n['’]t\b/i.test(`${m[2]} ${m[3]}`)) return null;
  const helper = { am: "aren't", is: "isn't", are: "aren't", was: "wasn't", were: "weren't", can: "can't", will: "won't", could: "couldn't", would: "wouldn't", should: "shouldn't" }[word]
    || (/^(?:has|have|had)$/.test(word) && BASE_OF_PARTICIPLE.has(lower(/^[a-z]*/i.exec(m[3])[0])) ? `${word}n't` : BASE_OF_S.has(word) ? "doesn't" : BASE_OF_PAST.has(word) && !VERBS.has(word) ? "didn't" : VERBS.has(word) ? "don't" : null);
  return helper ? [4, `${helper} ${who}`, "The question at the end repeats who it is about."] : null;
});
rule("\\b(?:I\\s+am|I['’]m|he\\s+is|he['’]s|she\\s+is|she['’]s)\\s+(student|teacher|doctor|engineer|developer|designer|nurse|lawyer|manager|driver|farmer|writer|artist|programmer|beginner|actor|singer|accountant)\\b(?=\\s*(?:$|[.,!?;])|\\s+(?:at|in|from|and|who|by|of)\\b)", (m) => [1, `${/^[aeiou]/i.test(m[1]) ? "an" : "a"} ${m[1]}`, "A job needs “a” or “an”."]);
const ONLY = { childrens: "children", womens: "women", mens: "men", feets: "feet", teeths: "teeth", sheeps: "sheep", mices: "mice", sceneries: "scenery", luggages: "luggage", homeworks: "homework", advices: "advice", equipments: "equipment" };
rule(`(?:^|\\s)(${Object.keys(ONLY).join("|")})\\b(?!['’])`, (m) => (/^[A-Z]/.test(m[1]) ? null : [1, ONLY[m[1]], "This word takes no “s”."]));
rule("\\bdiscuss(?:es|ed|ing)?(\\s+about)\\b", () => [1, "", "You discuss something, without “about”."]);
rule("\\b(inspite\\s+of)\\b", (m) => [1, /^I/.test(m[1]) ? "In spite of" : "in spite of", "Three words: “in spite of”."]);

/* ---- "have not took", "Had I knew" ---- */
const participleOf = (word) => { const base = BASE_OF_PAST.get(lower(word)), form = VERBS.get(base)?.participle; return form && !/^(?:was|were|did|showed)$/i.test(word) && form !== lower(word) && !BASE_OF_PARTICIPLE.has(lower(word)) && !VERBS.has(lower(word)) ? form : null; };
rule("\\b(?:(?:have|has|had)\\s+(?:I|you|he|she|we|they)(?:\\s+(?:ever|not))?|(?:have|has|had)(?:\\s+(?:not|never|already|just|also|always|ever))?|(?:have|has|had)n['’]t|['’]ve(?:\\s+(?:not|never|already|just))?)\\s+([a-z]+)\\b", (m) => { const form = participleOf(m[1]); return form ? [1, form, `After “have” or “had”, use “${form}”.`] : null; });

/* ---- "Mathematics are", "the furniture … are", "ten kilometres are a long distance" ---- */
rule(`${START}(?:mathematics|physics|economics|gymnastics|(?:the\\s+)?(?:furniture|information|equipment|luggage|homework|traffic|weather|advice|knowledge|software)(?:\\s+(?:in|on|about|from|of|for)\\s+(?:[a-z]+\\s+){0,2}?[a-z]+)?)\\s+(are|were|have|aren['’]t|weren['’]t|haven['’]t)\\b`, (m) => (/\band\b/i.test(m[0]) ? null : [1, agreeing(m[1], "one"), "This word counts as one: use the singular."]));
rule(`${START}(?:[a-z]+|\\d+)\\s+(?:kilomet(?:re|er)s|miles|dollars|rupees|years|hours|minutes|kilos|kilograms|days|weeks|months)\\s+(are|were)\\s+(?:a\\s+(?:long|short|big|small|large|lot|good|huge)|too\\s+(?:much|long|far)|not\\s+enough|enough)\\b`, (m) => (/^\W*(?:the|these|those|my|his|her|our|their|your)\b/i.test(m[0]) ? null : [1, agreeing(m[1], "one"), "One amount: use the singular."]));

/* ---- "asked me that where", "know where does he live", "the more …, better", "so tired that he can" ---- */
rule("\\b(?:ask|asks|asked)\\s+(?:me|him|her|us|them|you)\\s+(that\\s+(where|what|why|how|when|who|if|whether))\\b", (m) => [1, m[2], "“Asked” goes straight to the question word, without “that”."]);
rule("\\b(?:know|tell\\s+me|understand|wonder|remember|told\\s+me|asked\\s+me)\\s+(?:where|what|why|how|when)\\s+((do|does|did)\\s+(I|you|he|she|it|we|they)\\s+([a-z]+))\\b", (m) => {
  const verb = VERBS.get(lower(m[4]));
  return verb && lower(m[4]) !== "be" ? [1, `${m[3]} ${/did/i.test(m[2]) ? verb.past : /does/i.test(m[2]) ? verb.s : m[4]}`, "Inside a sentence, a question needs no “do”."] : null;
});
rule(`${START}the\\s+(?:more|less|[a-z]+er)\\s+[^,.!?;:]{2,50},\\s+(?:and\\s+)?(better|worse|more|less|easier|harder|faster|slower|higher|lower|happier|stronger|bigger|smaller)\\s+(?:${SUBJECT})\\b`, (m) => [1, `the ${m[1]}`, "“The more …, the better …”: “the” is needed twice."]);
rule("\\b(?:was|were)\\s+so\\s+[a-z]+\\s+that\\s+(?:I|he|she|it|we|they|you)\\s+(can['’]t|cannot|can\\s+not|can)\\b", (m) => [1, /^can$/i.test(m[1]) ? "could" : /['’]/.test(m[1]) ? "couldn't" : "could not", "The rest is in the past: use “could”."]);
rule(`${START}(suppose\\s+if|supposing\\s+if)\\b`, (m) => [1, m[1].split(/\s/)[0], "“Suppose” already means “if”."]);
rule(`${START}(?:when|if|after|before|until|unless|as\\s+soon\\s+as)\\s+it\\s+(will\\s+(rain|snow|stop|start|happen|work))\\b`, (m) => [1, `${m[2]}s`, "After “when” or “if”, no “will”."]);
rule(`\\b(?:have|has|['’]ve)\\s+been\\s+[a-z]+ing\\s+(?:here\\s+|there\\s+)?(from)\\s+(?:(?:19|20)\\d\\d|yesterday|childhood|last\\s+[a-z]+|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b(?!\\s*(?:to|till|until|[-–]))`, () => [1, "since", "It goes on until now: “since”."]);
rule(`${START}(?:not\\s+until|only\\s+(?:when|after))\\s+(?:${SUBJECT})\\s+[a-z]+(?:\\s+(?:home|there|here|back))?\\s+(I|you|he|she|it|we|they)\\s+([a-z]+)\\b`, (m) => { const text = turned(m[1], m[2]); return text ? [[1, 2], text, FIRST] : null; });
