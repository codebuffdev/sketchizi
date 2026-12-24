// Our own rules for common mistakes the grammar checker (Harper) does not know. Each one stays quiet when it is not
// sure: a mistake that is missed costs less than a correct sentence with a line under it.
import { SENTENCE_RULES } from "./sentenceRules.js";
import { BASE_OF_PARTICIPLE, BASE_OF_PAST, BASE_OF_S, PLURALS, SINGULARS, VERBS, ingForm } from "./verbForms.js";

const N = "two|three|four|five|six|seven|eight|nine|ten|eleven|twelve";
const UNIT = "second|minute|hour|day|week|month|year|decade";
const DAY = "monday|tuesday|wednesday|thursday|friday|saturday|sunday";
const MONTH = "january|february|march|april|may|june|july|august|september|october|november|december";
const DURATION = `(?:(?:the )?(?:last|past) )?(?:${N}|\\d+|many|several|a few|a couple of) (?:${UNIT})s|(?:a|an|one) (?:long time|${UNIT})|a long time|ages|(?:the )?(?:last|past) (?:${UNIT})`;
const PAST_POINT = `(?:19|20)\\d\\d|yesterday|childhood|birth|morning|(?:last|this) (?:night|week|month|year|summer|winter|${DAY}|morning)|(?:${DAY})|(?:${MONTH})`;
const NOT_VERBS = new Set("during something nothing anything everything morning evening king ring thing string spring building ceiling wedding interesting boring exciting amazing missing outstanding pending".split(" "));
const AUXILIARY = /\b(?:do|does|did|can|could|will|would|shall|should|may|might|must|let|lets|make|makes|made|have|has|had|help|helps|helped|see|saw|hear|heard|watch|watched|is|are|was|were|if|suggest|suggested|recommend|recommended|insist|insisted|require|requires|required|demand|demanded|propose|proposed|to|than|as)(?:n['’]t)?(?:\s+not)?\s+$/i;
const AFTER_NOUN = /^(?:\s*(?:$|[.,!?;:)])|\s+(?:is|was|are|were|has|have|had|who|that|which|and|but|or|in|on|at|from|with|to|for|by|when|because|will|can|could|would|should|did|does|told|said|called|came|went|named)\b)/i;
const FUNCTION_WORD = /^(?:\s*(?:$|[.,!?;])|\s+(?:to|on|in|the|a|an|my|his|her|our|their|your|it|him|them|me|us|that|with|from|at|into|every|very|and|this)\b)/i;

const like = (model, word) => (/^[A-Z]/.test(model) && !/^I\b/.test(model) ? word[0].toUpperCase() + word.slice(1) : word);
/** Does what comes after a noun show that the noun is complete, and not half of "user settings"? */
const nounEnds = (after) => { const next = /^\s+([a-z]+)/i.exec(after)?.[1]?.toLowerCase(); return AFTER_NOUN.test(after) || VERBS.has(next) || (BASE_OF_S.has(next) && !SINGULARS.has(next)); };
/** Is this where a statement begins? "He and my friend go" and "make the users go" do not count. */
function startsClause(line, index) {
  const before = line.slice(0, index), clause = before.split(/[.!?;]/).at(-1);
  if (!/(?:^|[.!?;:,]["”']?\s|\b(?:and|but|so|because|when|then|while|where)\s)\s*$/i.test(before)) return false;
  if (/\b(?:do|does|did|can|could|will|would|shall|should|may|might|must|let|lets|make|makes|made|making|help|helps|see|sees|saw|hear|watch|watched|had|not|if|suggest\w*|recommend\w*|both|or|nor|of|one|each|every|between|\w+n['’]t)\b/i.test(clause)) return false;
  if (!/(?:,|\band)\s+$/i.test(clause)) return true;
  // After "and": there has to be a statement before it already. "Mitch and his wife" is one subject.
  return (clause.replace(/(?:,|\band)\s+$/i, "").split(/,|\b(?:while|when|because|that|so|but)\b/i).at(-1) || "").toLowerCase().split(/[^a-z'’]+/).some((word) => /^(?:is|are|was|were|am|has|have)$/.test(word) || BASE_OF_S.has(word) || BASE_OF_PAST.has(word) || (VERBS.has(word) && !PLURALS.has(word)));
}
const list = (words) => [...words].join("|");

/** `[pattern, handler(match, line)]`: the handler returns `[group, fix, message]`, the group that is replaced, or `[first, last]` for all from one to another. */
const RULES = [];
const rule = (pattern, handler) => RULES.push([new RegExp(pattern, "dgi"), handler]);

/* ---- "He can speaks", "she will comes", "did not went" ---- */
rule("\\b(can|could|will|would|shall|should|may|might|must|cannot|do|does|did|(?:ca|could|wo|would|should|might|must|do|does|did)n['’]t)( not| never| also| always| only| still| easily| really)?\\s+([a-z]+)\\b", (m, line) => {
  const [, helper, adverb = "", word] = m;
  if (/^[A-Z]/.test(helper) || /\b(?:the|a|an|this|that|my|his|her|our|their|your|trash|garbage|paint|spray|beer|soda|gas|tin|free|good|last)\s+$/i.test(line.slice(0, m.index))) return null; // "the can leaks", "his will states"
  if (/^do(?:es)?$|^did$/i.test(helper) && !adverb) return null; // "what he does works"
  const verb = word.toLowerCase();
  const base = BASE_OF_S.get(verb) || (/^(?:found|left|felt|saw|fell|ground|wound|lay|bore|cost)$/.test(verb) ? null : BASE_OF_PAST.get(verb));
  if (!base || base === verb || base === "be" || (verb === "needs" && /^must$/i.test(helper)) || (verb === "got" && /^d/i.test(helper))) return null;
  return [3, base, `After “${helper}${adverb}”, use the plain form of the verb.`];
});

/* ---- "I am living here since 2020", "I am waiting since two hours" ---- */
rule(`\\b(am|is|are|['’]m|['’]re)( not)?\\s+([a-z]+ing)\\b((?:\\s+[\\w'’]+){0,5}?)\\s+since\\s+(?:${DURATION}|${PAST_POINT})\\b`, (m) => {
  const [, be, not = "", verb, between] = m;
  if (NOT_VERBS.has(verb.toLowerCase()) || /\b(?:who|that|which|and|but|has|have|had|was|were|been)\b/i.test(between)) return null;
  const have = { am: "have", is: "has", are: "have" }[be.toLowerCase()] || "’ve";
  return [[1, 3], `${have}${not} been ${verb}`, "It started in the past and goes on: use “have been”."];
});
rule(`\\b(am|is|are)\\s+(here|there|sick|ill|married|away|busy|friends)\\s+since\\s+(?:${DURATION}|${PAST_POINT})\\b`, (m) => [1, m[1].toLowerCase() === "is" ? "has been" : "have been", "It started in the past and goes on: use “have been”."]);
rule(`\\b(I|we|they|you|he|she)\\s+(live|lives|work|works|know|knows|study|studies)\\b((?:\\s+[\\w'’]+){0,4}?)\\s+since\\s+(?:${DURATION}|${PAST_POINT})\\b`, (m) => {
  const base = BASE_OF_S.get(m[2].toLowerCase()) || m[2].toLowerCase();
  return [2, `${/^s?he$/i.test(m[1]) ? "has" : "have"} ${VERBS.get(base).participle}`, "It started in the past and goes on: use “have”."];
});
rule(`\\b(since)\\s+(?:${DURATION})\\b(?!\\s+(?:ago|before|earlier|back))`, (m) => (/since\s+(?:the )?(?:last|past)\s+(?:second|minute|hour|day|week|month|year|decade)$/i.test(m[0]) ? null : [1, like(m[1], "for"), "“Since” goes with a starting point, “for” with a length of time."]));

/* ---- "I have seen him yesterday" ---- */
rule(`\\b(have|has|['’]ve)( not|n['’]t)?( already| just)?\\s+([a-z]+)((?:\\s+[\\w-]+){0,4}?)\\s+(yesterday|just now|last (?:night|week|month|year|summer|winter|${DAY})|(?:${N}|\\d+|a few|many|several|a couple of|an?|one) (?:${UNIT})s? ago|in (?:19|20)\\d\\d)(?![\\w'’-])`, (m, line) => {
  const [, have, not = "", , word, between, when] = m;
  const participle = word.toLowerCase();
  const base = BASE_OF_PARTICIPLE.get(participle);
  if (!base || /\b(?:should|could|would|might|may|must|to|will|not|having|cannot|can)(?:n['’]t)?\s+(?:\w+ly\s+|also\s+)?$/i.test(line.slice(0, m.index))) return null;
  const rest = between.trim().split(/\s+/).filter(Boolean);
  if (rest.some((item, i) => /^(?:who|that|which|when|what|where|how|why|if|because|and|but|or|since|until|till|from|for|over|than|by|of|as|between|before|after|during|within|i|we|he|she|they|was|were|is|are|had|did|to)$/i.test(item) || (/^you$/i.test(item) && i < rest.length - 1) || BASE_OF_PARTICIPLE.has(item.toLowerCase()) || /ed$/i.test(item))) return null;
  if (/^(?:my|his|our|their|your|the)$/i.test(rest.at(-1) || "")) return null; // "my last year"
  if (/^(?:in|last)/i.test(when) && /^\s+[a-z]/i.test(line.slice(m.index + m[0].length)) && !/^\s+(?:and|but|when|because|with|at|in|for|so|after|before|while)\b/i.test(line.slice(m.index + m[0].length))) return null; // "last week tickets"
  const subject = /(\w+)\s*$/.exec(line.slice(0, m.index))?.[1]?.toLowerCase();
  const past = base === "be" ? (/^has$/i.test(have) || subject === "i" ? "was" : "were") : VERBS.get(base).past;
  const lead = /^['’]/.test(have) ? " " : "";
  if (not) return base === "be" ? null : [[1, 4], `${lead}did${not} ${base}`, `“${when}” is over: use the simple past.`];
  return [[1, 4], `${lead}${past}`, `“${when}” is over: use the simple past.`];
});

/* ---- "a two brothers" ---- */
rule(`\\b(an?)\\s+(${N}|[2-9]|[1-9]\\d)\\s+([a-z]+)\\b`, (m, line) => (SINGULARS.has(m[3].toLowerCase()) && AFTER_NOUN.test(line.slice(m.index + m[0].length)) ? [[1, 2], like(m[1], m[2]), "No “a” before a number of things."] : null));

/* ---- "married with a doctor" ---- */
rule("\\b(?:is|am|are|was|were|be|been|got|get|gets|getting)\\s+married\\s+(with)\\s+(him|her|them|me|you|someone|an?|the|my|his|our|their|your)\\b(?:\\s+([a-z]+)(?:\\s+([a-z]+))?)?", (m) => {
  const home = /^(?:child|children|kid|kids|baby|babies|son|sons|daughter|daughters|family|dog|dogs|cat|cats|mortgage|toddler|newborn|help|blessing|blessings|ring|two|three|four|house|ceremony|young|little|small)$/i;
  return home.test(m[3] || "") || home.test(m[4] || "") ? null : [1, "to", "You are married “to” someone."];
});

/* ---- "one of my friend lives", "every users" ---- */
rule(`\\bone\\s+of\\s+(?:my|his|her|our|their|your|the|these|those)\\s+(?:(?:best|good|close|old|new|first|most|biggest|important|great|greatest|popular|famous|favourite|favorite|main|oldest|worst|young|other|many)\\s+){0,2}(${list(PLURALS.keys())})\\b(?!['’-])`, (m, line) => {
  const after = line.slice(m.index + m[0].length);
  const next = /^\s+([a-z]+)/i.exec(after)?.[1]?.toLowerCase();
  return AFTER_NOUN.test(after) || (BASE_OF_S.has(next) && !SINGULARS.has(next)) || next === "lives" ? [1, PLURALS.get(m[1].toLowerCase()), "“One of” several: use the plural."] : null;
});
rule(`\\b(?:every|each)\\s+(${list(SINGULARS.keys())})\\b(?!['’-])`, (m, line) => (!nounEnds(line.slice(m.index + m[0].length)) ? null : [1, SINGULARS.get(m[1].toLowerCase()), "“Every” and “each” go with one thing."]));

/* ---- "neither of them are", "everyone have", "one of my friends are" ---- */
const ONE = { are: "is", were: "was", have: "has", do: "does", "don't": "doesn't", "don’t": "doesn’t", "aren't": "isn't", "weren't": "wasn't", "haven't": "hasn't" };
const single = (m, line, message) => (AUXILIARY.test(line.slice(0, m.index)) ? null : [1, ONE[m[1].toLowerCase()], message]);
const PLURAL_VERB = "(aren't|weren't|haven't|don['’]t|are|were|have|do)";
rule(`\\b(?:neither|either|each)\\s+of\\s+(?:them|us|you|(?:the|these|those|my|his|her|our|their|your)\\s+(?:two\\s+)?[a-z]+s)\\s+${PLURAL_VERB}\\b`, (m, line) => single(m, line, "“Neither”, “either” and “each” count as one."));
rule(`\\bone\\s+of\\s+(?:them|us|(?:my|his|her|our|their|your|the|these|those)\\s+(?:[a-z]+\\s+)?(?:${list(SINGULARS.keys())}))\\s+${PLURAL_VERB}\\b`, (m, line) => single(m, line, "It is about one of them: use the singular."));
rule(`\\b(?:everyone|everybody|someone|somebody|nobody|anybody|anyone|no one|everything|nothing|something)\\s+${PLURAL_VERB}\\b`, (m, line) => (/\b(?:and|or)\s+$/i.test(line.slice(0, m.index)) ? null : single(m, line, "Words like “everyone” count as one.")));
const PLURAL_OF = { is: "are", was: "were", has: "have", "isn't": "aren't", "wasn't": "weren't", "hasn't": "haven't", "doesn't": "don't", "doesn’t": "don’t" };
const SINGULAR_VERB = "(isn't|wasn't|hasn't|doesn['’]t|is|was|has)";
rule(`\\b(?:(?:many|most|some|all|few|other|these|those|poor|rich|old|young)\\s+)?people\\s+${SINGULAR_VERB}\\b`, (m, line) => (startsClause(line, m.index) ? [1, PLURAL_OF[m[1].toLowerCase()], "“People” is plural."] : null));
rule(`\\bthe\\s+police\\s+${SINGULAR_VERB}\\b`, (m, line) => (startsClause(line, m.index) ? [1, PLURAL_OF[m[1].toLowerCase()], "“Police” is plural."] : null));
rule(`\\bboth\\s+of\\s+(?:them|us|you|(?:the|these|those|my|his|her|our|their|your)\\s+[a-z]+s)\\s+${SINGULAR_VERB}\\b`, (m, line) => (startsClause(line, m.index) ? [1, PLURAL_OF[m[1].toLowerCase()], "“Both” is two: use the plural."] : null));
rule(`\\b(?:(?:the|my|his|her|our|their|your|these|those)\\s+)?(${list(SINGULARS.keys())})\\s+${SINGULAR_VERB}\\b`, (m, line) => (new RegExp(`^(?:${UNIT}|way|thing|book|movie|film|life|work)s?$|^lives$`, "i").test(m[1]) || !startsClause(line, m.index) || (/(?:,|\band)\s+$/i.test(line.slice(0, m.index)) && /^[a-z]+\s+[a-z'’]+$/i.test(m[0])) || /^\s+(?:an?|the|what|when|how|about)\b/i.test(line.slice(m.index + m[0].length)) ? null : [2, PLURAL_OF[m[2].toLowerCase()], "There is more than one: use the plural."]));
rule("\\b(?:the\\s+)?news\\s+(are|were|have)\\b", (m, line) => (startsClause(line, m.index) ? [1, ONE[m[1].toLowerCase()], "“News” counts as one."] : null));
rule(`\\b(?:my|his|her|our|their|your|the|these|those)\\s+(${list(SINGULARS.keys())})\\s+(${list(BASE_OF_S.keys())})\\b(?!['’-])`, (m, line) => {
  const after = line.slice(m.index + m[0].length), base = BASE_OF_S.get(m[2].toLowerCase());
  if (["is", "has"].includes(m[2].toLowerCase()) || !startsClause(line, m.index) || !(FUNCTION_WORD.test(after) || /^\s+(?:here|there|football|cricket|together|well|like|too|a lot)\b/i.test(after))) return null;
  return [2, base, "There is more than one: the verb has no “s”."];
});
rule(`\\bthere\\s+(is|was)\\s+(?:many|several|(?:${N})\\s+[a-z]+s)\\b`, (m, line) => (/\b(?:one|1)\b/i.test(line.slice(m.index + m[0].length, m.index + m[0].length + 6)) ? null : [1, /^is$/i.test(m[1]) ? "are" : "were", "There is more than one: use the plural."]));

/* ---- "The user click on the button" ---- */
const PLAIN = [...VERBS.keys()].filter((base) => !/^(?:be|do|let|set|put|cut|hit|read|cost|hurt|quit|have|test|order|design|result|study|answer|support|offer|request|return|search|start|stop|place|change|check|increase|help|call|look|visit|work|play|walk|talk|show|need|use|love|like|save|update|upload|download|display|store|type|tap|copy|load|launch|repair|touch|view|win|wish|worry|smile|laugh|dance|cook|paint|jump|hope|fight|drive|ride|run|fall|fly|feel|cry|count|connect|edit|drink|sleep|swim|throw|travel|treat|trust|try|turn|wait|wash|waste|watch|test|share|respect|reply|promise|practise|pass|move|miss|hold|lead|mean|kill|fix|fill|finish|open|close|clean|sing|spend|stand|steal|sit|wear|say|make|hate|respond|exist)$/.test(base));
const SURE_BEFORE_A_FUNCTION_WORD = ["click", "want", "need", "open", "try", "work", "play", "love", "use", "help", "start", "look", "wait"];
rule(`\\b(?:the|this|that|my|his|her|our|their|your)\\s+(?:${list(PLURALS.keys())})\\s+(${list([...PLAIN, ...SURE_BEFORE_A_FUNCTION_WORD])})\\b(?!['’-])`, (m, line) => {
  const after = line.slice(m.index + m[0].length);
  if (!FUNCTION_WORD.test(after) || !startsClause(line, m.index)) return null;
  if (SURE_BEFORE_A_FUNCTION_WORD.includes(m[1].toLowerCase()) && !/^\s+(?:to|on|the|a|an|my|his|her|it)\b/i.test(after)) return null;
  return [1, VERBS.get(m[1].toLowerCase()).s, "One person or thing: the verb ends in “s”."];
});

rule(`\\b(?:every|each)\\s+(?:${list([...PLURALS.keys(), "people"])})\\s+(have|need|want|go|come|know|get|take|write|think)\\b`, (m, line) => (startsClause(line, m.index) && FUNCTION_WORD.test(line.slice(m.index + m[0].length)) ? [1, VERBS.get(m[1].toLowerCase()).s, "“Every” and “each” count as one."] : null));

/* ---- "I prefer tea than coffee" ---- */
rule("\\bprefer(?:s|red)?\\s+((?:[\\w'’]+\\s+){1,5}?)(than)\\b", (m) => (/\b(?:more|less|rather|other|better|\w+er)\s/i.test(m[1]) ? null : [2, /^to\s/i.test(m[1]) ? "rather than" : "to", "You prefer one thing “to” another."]));

/* ---- "could of done", "its raining", "your welcome", "lets go" ---- */
rule("\\b(?:could|should|would|might|must)(?:n['’]t| not)?(?:\\s+(?:I|you|he|she|we|they))?\\s+(of)\\s+([a-z]+)", (m) => (BASE_OF_PARTICIPLE.has(m[2].toLowerCase()) || /^(?:been|had|gone)$/i.test(m[2]) ? [1, "have", "It sounds like “of”, but it is “have”."] : null));
rule("\\b(its)\\s+(?:raining|snowing|been|going to|not(?! (?:in|un)[a-z]{4})|an?|okay|ok)\\b", (m) => [1, like(m[1], "it’s"), "Short for “it is” or “it has”: “it’s”."]);
rule("\\b(your)\\s+welcome\\b(?=\\s*(?:$|[.!,]))", (m) => [1, like(m[1], "you’re"), "Short for “you are”: “you’re”."]);
rule("(?:^|[.!?,]\\s+|\\b(?:so|ok|okay|then|now)\\s+)(lets)\\s+(?:go|see|meet|start|do|try|talk|get|make|have|take|play|eat|move|begin|check|discuss)\\b", (m) => [1, like(m[1], "let’s"), "Short for “let us”: “let’s”."]);

/* ---- Small words that are missing or too many ---- */
rule("\\bexplain(?:s|ed)?\\s+(me|him|us|them)(?:\\s+(this|that|it))?\\b(?!\\s+(?:as|to|in|away))", (m) => (m[2] ? [[1, 2], `${m[2]} to ${m[1]}`, "You explain something “to” someone."] : [1, `to ${m[1]}`, "You explain something “to” someone."]));
rule("\\blisten(?:s|ed|ing)?\\s+(music|songs|me|him|her|them|my)\\b", (m) => [1, `to ${m[1]}`, "You listen “to” something."]);
rule("\\b(?:go|goes|went|going|gone|come|comes|came|coming|return|returned|reach|reached)\\s+(to home)\\b(?=\\s*(?:$|[.,!?]|\\s(?:and|at|by|early|late|after|because|when|now)\\b))", (m) => [1, "home", "No “to” before “home”."]);
rule("\\b(cope up with|return(?:ed)? back|repeat(?:ed)? again|revert(?:ed)? back|comprises of)\\b", (m) => [1, m[1].replace(/ up with$/i, " with").replace(/ (?:back|again|of)$/i, ""), "One word says it already."]);
rule("\\b(?:am|is|are|was|were|be|got|get)\\s+(?:very\\s+)?angry\\s+(on)\\s+(?:me|him|her|them|us|you|my|his)\\b", (m) => [1, "with", "You are angry “with” someone."]);

/* ---- "junior than me", "afraid from dogs", "interested for" ---- */
rule("\\b(?:senior|junior|superior|inferior)\\s+(than)\\b", (m) => [1, "to", "It is “senior to”, “junior to”."]);
rule("\\b(elder)\\s+than\\b", (m) => [1, "older", "With “than”, use “older”."]);
rule("\\bafraid\\s+(from)\\b", (m) => [1, "of", "You are afraid “of” something."]);
rule("\\binterested\\s+(for)\\s+(?:this|that|the|a|an|my|your|his|her|it|learning|working)\\b", (m) => [1, "in", "You are interested “in” something."]);
rule("\\b(enter(?:s|ed)?\\s+into)\\s+(?:the|my|his|her|our|their|your|a)\\s+(?:room|house|class|classroom|office|building|hall|shop|kitchen|school|car)\\b", (m) => [1, m[1].split(/\s/)[0], "You enter a place, without “into”."]);

/* ---- "I am used to wake up", "he enjoys to play", "he insisted to go" ---- */
const plainVerb = (word) => { const base = word.toLowerCase(); return VERBS.has(base) && base !== "be" && !/^(?:work|help|change|love|support|travel|study|practice|play|sleep|visit|rest|design|talk|test|answer|use|run|walk|dance|view|need|drink|place|report)$/.test(base) ? base : null; };
rule("\\b(?:I\\s+am|I['’]m|he\\s+is|he['’]s|she\\s+is|she['’]s|we\\s+are|we['’]re)(?:\\s+not)?\\s+used\\s+to\\s+([a-z]+)\\b", (m) => (plainVerb(m[1]) ? [1, ingForm(plainVerb(m[1])), "After “be used to”, use the “-ing” form."] : null));
rule("\\blook(?:s|ed|ing)?\\s+forward\\s+to\\s+([a-z]+)\\b", (m) => (plainVerb(m[1]) ? [1, ingForm(plainVerb(m[1])), "After “look forward to”, use the “-ing” form."] : null));
rule("\\b(?:enjoy|avoid|dislike)(?:s|ed)?\\s+(to\\s+([a-z]+))\\b", (m) => (VERBS.has(m[2].toLowerCase()) ? [1, ingForm(m[2].toLowerCase()), "After this verb, use the “-ing” form."] : null));
rule("\\b(?:he|she|they|we|I|you)\\s+insist(?:s|ed)?\\s+(to\\s+([a-z]+))\\b", (m) => (VERBS.has(m[2].toLowerCase()) ? [1, `on ${ingForm(m[2].toLowerCase())}`, "You insist “on” doing something."] : null));
const SUBJECT = { me: "I", him: "he", her: "she", us: "we", them: "they", you: "you" };
const OBJECT = { i: "me", he: "him", she: "her", we: "us", they: "them", you: "you", it: "it" };
rule("\\bsuggest(?:s|ed)?\\s+(me|him|her|us|them|you)\\s+(to)\\s+[a-z]+\\b", (m) => [[1, 2], `that ${SUBJECT[m[1].toLowerCase()]}`, "You suggest “that” someone does something."]);
rule("(?:^|[.,!?;]\\s|\\b(?:and|but|so)\\s)\\s*(?:I|we|they|he|she)\\s+wants?\\s+(that\\s+(I|you|he|she|we|they|it))\\s+([a-z]+)\\b", (m) => (VERBS.has(m[3].toLowerCase()) ? [1, `${OBJECT[m[2].toLowerCase()]} to`, "You want someone “to” do something."] : null));

/* ---- "I am knowing", "I am having two cars", "I am not agree", "I can able to" ---- */
rule("\\b(I|he|she|we|they|you)\\s+(am|is|are)\\s+(knowing|understanding|believing|owning|belonging|wanting|needing)\\b", (m) => { const base = m[3].toLowerCase().replace(/ing$/, "").replace(/^believ$/, "believe"); return [[2, 3], /^s?he$/i.test(m[1]) ? `${base}s` : base, "This verb is not used with “-ing” here."]; });
rule(`\\b(I|he|she|we|they|you)\\s+(am|is|are)\\s+(having)\\s+(?:(?:an?|${N}|\\d+|many|some|no)\\s+)?(?:cars?|bikes?|house|houses|brothers?|sisters?|sons?|daughters?|child|children|phones?|laptops?|dogs?|cats?|doubts?|questions?|money|experience|degree|idea|ideas)\\b`, (m) => [[2, 3], /^s?he$/i.test(m[1]) ? "has" : "have", "For what someone owns, use “have”."]);
rule("\\b(am|is|are)\\s+(not)\\s+(agree)\\b", (m) => [[1, 3], `${/^is$/i.test(m[1]) ? "does" : "do"} not agree`, "“Agree” is a verb: “do not agree”."]);
rule("\\b(can|could)\\s+(able\\s+to)\\b", (m) => [[1, 2], m[1], "“Can” already means “able to”."]);
rule("\\b(?:will|would|should|may|might|must)\\s+(able\\s+to)\\b", (m) => [1, "be able to", "“Be” is missing."]);

/* ---- "When I will reach home, …", "What you want?", "He asked me where was I" ---- */
rule("(?:^|[.!?;,]\\s)\\s*(?:and\\s+|but\\s+)?(?:when|if|after|before|until|once|unless|as\\s+soon\\s+as)\\s+(I|you|he|she|we|they|it)\\s+(will)\\s+([a-z]+)\\b", (m, line) => {
  const verb = VERBS.get(m[3].toLowerCase());
  const next = /^\s+([a-z]+)/i.exec(line.slice(m.index + m[0].length))?.[1]?.toLowerCase() || "";
  if (/^be$/i.test(m[3])) return /(?:ing|ed)$/.test(next) || BASE_OF_PARTICIPLE.has(next) ? null : [[2, 3], /^i$/i.test(m[1]) ? "am" : /^(?:he|she|it)$/i.test(m[1]) ? "is" : "are", "After “when” or “if”, no “will”."];
  return verb && !/\?\s*$/.test(line) ? [[2, 3], /^(?:he|she|it)$/i.test(m[1]) ? verb.s : m[3], "After “when” or “if”, no “will”."] : null;
});
rule("^\\s*(?:what|where|why|when|how)\\s+(you|they|we|I)\\s+([a-z]+)\\b[^,.!?]*\\?\\s*$", (m) => (VERBS.has(m[2].toLowerCase()) && !/\s(?:is|are|was|were|do|does|did|will|can)\s/i.test(m[0].slice(m.indices[2][1] - m.index)) ? [1, `do ${m[1]}`, "A question needs “do”."] : null));
rule("^\\s*(?:what|where|why|when|how)\\s+(you|they|we|I|he|she|it)\\s+(am|are|is|was|were|can|will|should)\\s+[a-z]+(?:\\s+[a-z]+){0,4}\\?\\s*$", (m) => [[1, 2], `${m[2]} ${m[1]}`, "In a question the verb comes first."]);
rule("\\b(?:asked|ask|asks|told|tell|know|knows|wonder|wondered|wondering)\\s+(?:me\\s+|him\\s+|her\\s+|us\\s+|them\\s+|you\\s+)?(?:where|what|why|how|when)\\s+(am|is|are|was|were)\\s+(I|he|she|you|we|they)\\b(?!\\s*[?,])", (m, line) => (/\?/.test(line.slice(m.index)) ? null : [[1, 2], `${m[2]} ${m[1]}`, "Inside a sentence, the person comes before the verb."]));

/* ---- "this books", "these book", "is best player", "sings good", "Myself Rahul" ---- */
rule(`\\b(this)\\s+(${list(SINGULARS.keys())})\\b(?!['’-])`, (m, line) => (BASE_OF_S.has(m[2].toLowerCase()) || /^(?:lives|people|places|dreams|questions|answers|reports|tests|steps|shops|houses|parties|pages|screens|files|books|stores|photos|cars|parts|features|documents|tools|servers|games|films|projects|problems|classes|branches|processes|boxes|watches|guests|exams|messages|letters|goals)$/i.test(m[2]) && !/^\s+(?:are|were|have)\b/i.test(line.slice(m.index + m[0].length)) ? null : /^\s*(?:$|[.!?])|^\s+(?:is|are|was|were|has|have|in|on|at|from)\b/i.test(line.slice(m.index + m[0].length)) ? [1, like(m[1], "these"), "More than one: “these”."] : null));
rule(`\\b(?:these|those)\\s+(${list(PLURALS.keys())})\\b(?!['’-])`, (m, line) => (/^\s+(?:is|was|are|were|has|have|will|can)\b|^\s*(?:$|[.!?])/i.test(line.slice(m.index + m[0].length)) ? [1, PLURALS.get(m[1].toLowerCase()), "After “these” and “those”, use the plural."] : null));
rule(`\\b(?:is|was|am)\\s+(best|worst|biggest|tallest|fastest|smartest|oldest|youngest|smallest|richest)\\s+(?!man\\b)(?:${list(PLURALS.keys())})\\b`, (m) => [1, `the ${m[1]}`, "“The” is missing."]);
rule("\\b(?:sing|sings|sang|speak|speaks|spoke|play|plays|played|dance|dances|danced|write|writes|wrote|drive|drives|drove|cook|cooks|cooked|work|works|worked)\\s+(?:very\\s+|so\\s+|really\\s+)?(good)\\b(?=\\s*(?:$|[.!?]))", (m) => [1, "well", "How somebody does it: “well”."]);
rule("\\b(?:my|his|her|your)\\s+(hairs\\s+(?:are|were))\\b", (m) => [1, /were$/i.test(m[1]) ? "hair was" : "hair is", "“Hair” counts as one."]);
rule("(?:^|[.!?]\\s)\\s*(myself)\\s+([a-z]+)\\b", (m) => (/^[A-Z][a-z]/.test(m[2]) ? [1, "I am", "To introduce yourself: “I am”."] : null));

/** Findings for one line, in the same shape as the checker's. */
export function extraIssues(line) {
  const found = [];
  for (const [pattern, handler] of [...SENTENCE_RULES, ...RULES]) {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(line); match; match = pattern.exec(line)) {
      const result = handler(match, line);
      if (!result) { pattern.lastIndex = match.index + Math.max(1, /^\w+/.exec(match[0])?.[0].length || 1); continue; }
      const [group, text, message] = result;
      const [first, last] = Array.isArray(group) ? group : [group, group];
      const start = match.indices[first][0];
      found.push({ start, end: match.indices[last][1], kind: "Grammar", message, fixes: [{ type: "replace", text }] });
    }
  }
  return found;
}
