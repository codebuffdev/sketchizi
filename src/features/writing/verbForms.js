// Forms of common English words, for our own grammar rules. Words that are left out are simply not judged.

// base, past, past participle
const IRREGULAR = `be was been|become became become|begin began begun|break broke broken|bring brought brought|build built built|buy bought bought|catch caught caught|choose chose chosen|come came come|do did done|draw drew drawn|drink drank drunk|drive drove driven|eat ate eaten|fall fell fallen|feel felt felt|fight fought fought|find found found|fly flew flown|forget forgot forgotten|get got got|give gave given|go went gone|grow grew grown|have had had|hear heard heard|hide hid hidden|hold held held|keep kept kept|know knew known|lead led led|learn learned learned|leave left left|lend lent lent|lose lost lost|make made made|mean meant meant|meet met met|pay paid paid|ride rode ridden|ring rang rung|rise rose risen|run ran run|say said said|see saw seen|sell sold sold|send sent sent|show showed shown|sing sang sung|sit sat sat|sleep slept slept|speak spoke spoken|spend spent spent|stand stood stood|steal stole stolen|swim swam swum|take took taken|teach taught taught|tell told told|think thought thought|throw threw thrown|understand understood understood|wake woke woken|wear wore worn|win won won|write wrote written|put put put|cut cut cut|read read read|set set set|hit hit hit|let let let|cost cost cost|hurt hurt hurt|quit quit quit`.split("|").map((row) => row.split(" "));

const REGULAR = `accept add agree allow announce answer apply appear arrive ask attend avoid believe belong call carry celebrate change check clean click close collect compare complain complete connect consider contain continue convert cook copy correct count create cry dance decide delete deliver deny depend describe design destroy develop disappear discover discuss display download earn edit encourage enjoy enter exist expect explain fail fetch fill finish fix follow handle happen hate help hope identify imagine improve include increase inform install introduce invite join jump kill laugh launch like listen live load look love manage marry miss move need notice obey offer open order paint participate pass perform play practise prefer prepare prevent produce promise protect provide publish pull push reach receive recommend reduce refuse reject remain remember remind remove repair replace reply represent require respect respond return save scroll search seem select serve share smile solve start stay stop store study submit succeed suffer suggest support talk tap test thank touch travel treat trust try turn type update upload use validate visit wait walk want warn wash waste watch wish work worry`.split(" ");

const thirdPerson = (base) => ({ be: "is", have: "has", do: "does", go: "goes" })[base]
  || (/[^aeiou]y$/.test(base) ? `${base.slice(0, -1)}ies` : /(s|x|z|ch|sh|o)$/.test(base) ? `${base}es` : `${base}s`);
function regularPast(base) {
  if (/e$/.test(base)) return `${base}d`;
  if (/[^aeiou]y$/.test(base)) return `${base.slice(0, -1)}ied`;
  if (["stop", "tap", "prefer", "submit"].includes(base)) return `${base}${base.at(-1)}ed`;
  return `${base}ed`;
}

/** base -> { s, past, participle } */
export const VERBS = new Map([
  ...REGULAR.map((base) => [base, { s: thirdPerson(base), past: regularPast(base), participle: regularPast(base) }]),
  ...IRREGULAR.map(([base, past, participle]) => [base, { s: thirdPerson(base), past, participle }]),
]);

/** "wake" -> "waking" */
export function ingForm(base) {
  if (["stop", "tap", "prefer", "submit", "begin", "get", "forget", "put", "cut", "set", "let", "hit", "quit", "run", "swim", "sit", "win"].includes(base)) return `${base}${base.at(-1)}ing`;
  return `${/[^e]e$/.test(base) && base !== "be" ? base.slice(0, -1) : base}ing`;
}

const by = (form) => new Map([...VERBS].map(([base, forms]) => [forms[form], base]));
/** "speaks" -> "speak", "went" -> "go", "seen" -> "see" */
export const BASE_OF_S = by("s");
export const BASE_OF_PAST = by("past");
export const BASE_OF_PARTICIPLE = by("participle");

const IRREGULAR_PLURALS = { child: "children", man: "men", woman: "women", person: "people", wife: "wives", life: "lives", city: "cities", country: "countries", company: "companies", family: "families", story: "stories", baby: "babies", class: "classes", box: "boxes", boss: "bosses", process: "processes", branch: "branches", watch: "watches", party: "parties", library: "libraries", category: "categories", activity: "activities" };
// People and things that are counted. No groups ("team", "staff"): both "is" and "are" go with those.
const NOUNS = `friend brother sister son daughter uncle aunt cousin neighbour neighbor teacher student doctor nurse engineer lawyer manager customer client user developer designer player colleague classmate roommate parent boy girl actor singer writer reader driver farmer worker employee employer guest visitor member leader expert book movie film song game car bike phone laptop computer house room school college shop store hotel restaurant hospital office project product problem reason question answer idea lesson subject exam test place town village animal dog cat bird tree flower photo picture page button screen file folder server service request response feature application app website tool device document word sentence letter email message report task step part item example dream goal mistake habit hobby skill job month week year day thing way`.split(" ");
/** singular -> plural and back */
export const PLURALS = new Map([...NOUNS.map((noun) => [noun, `${noun}s`]), ...Object.entries(IRREGULAR_PLURALS).filter(([noun]) => noun !== "family")]);
export const SINGULARS = new Map([...PLURALS].map(([one, many]) => [many, one]));
