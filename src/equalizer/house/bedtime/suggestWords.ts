// The words the story suggestions search with and judge by, all in one place so the list can
// grow: Danish search words for stories and fairy tales read aloud (each for an age range),
// words that make a story too scary for the young, words that mark a song, and words that tell
// Danish from other languages. Matching is on lower case words; see suggest.ts.
// Claude AI, 2026-12-21.

export interface SearchWord {
  /** what is searched for */
  q: string;
  /** the youngest and oldest age it is for, when not all */
  min?: number;
  max?: number;
}

export const SEARCH_WORDS: SearchWord[] = [
  { q: "godnathistorie" },
  { q: "godnathistorier for børn" },
  { q: "eventyr for børn" },
  { q: "højtlæsning for børn" },
  { q: "lydbog for børn" },
  { q: "historier for børn" },
  { q: "børnehistorie" },
  { q: "eventyr oplæsning" },
  { q: "rolige historier at sove til" },
  { q: "godnathistorie for de mindste", max: 5 },
  { q: "eventyr med prinsesser", max: 8 },
  { q: "dyrehistorier for børn", max: 9 },
  { q: "fabler for børn", min: 5 },
  { q: "H.C. Andersen eventyr", min: 5 },
  { q: "Grimms eventyr på dansk", min: 6 },
  { q: "folkeeventyr", min: 6 },
  { q: "kapitelbog højtlæsning", min: 7 },
  { q: "uhyggelige historier for børn", min: 9 },
  { q: "spøgelseshistorie for børn", min: 9 },
  { q: "gyserhistorie for børn", min: 11 },
];

/** Below this age a title with a scary word is left out. */
export const SCARY_AGE = 9;

/** Matched inside words too, as Danish puts words together (spøgelseshistorie). */
export const SCARY_WORDS = [
  "spøgelse",
  "heks",
  "monster",
  "uhygge",
  "uhyggelig",
  "gys",
  "gyser",
  "skræk",
  "mareridt",
  "vampyr",
  "zombie",
  "dæmon",
  "halloween",
  "horror",
  "scary",
  "creepy",
  "ghost",
  "witch",
  "djævel",
  "uhyre",
  "dræber",
  "mord",
  "blodig",
  "skelet",
  "kidnap",
];

/** Whole words or phrases that mark a song or music rather than a story. */
export const SONG_WORDS = [
  "sang",
  "sange",
  "sangen",
  "børnesang",
  "børnesange",
  "vuggevise",
  "vuggeviser",
  "sangleg",
  "remix",
  "karaoke",
  "instrumental",
  "lyrics",
  "song",
  "songs",
  "nursery rhyme",
  "nursery rhymes",
  "lullaby",
  "official video",
  "music video",
  "musikvideo",
  "feat",
  "ft",
];

/** Whole words that are Danish (and not the same word in a nearby language). */
export const DANISH_WORDS = [
  "og",
  "af",
  "til",
  "med",
  "den",
  "det",
  "et",
  "på",
  "om",
  "fra",
  "hvordan",
  "historie",
  "historien",
  "historier",
  "eventyr",
  "eventyret",
  "godnat",
  "godnathistorie",
  "godnathistorier",
  "børn",
  "børnene",
  "børnehistorie",
  "lille",
  "prinsesse",
  "prinsessen",
  "højtlæsning",
  "oplæsning",
  "oplæst",
  "lydbog",
  "fortælling",
  "fortællinger",
  "kapitel",
  "dansk",
  "nissen",
  "bamse",
  "mor",
  "far",
];

/** Whole words that are English, German, Swedish or Norwegian, and not Danish. */
export const FOREIGN_WORDS = [
  // English
  "the",
  "and",
  "story",
  "stories",
  "bedtime",
  "kids",
  "children",
  "tale",
  "tales",
  "fairy",
  "read",
  "aloud",
  "with",
  "of",
  // German
  "und",
  "die",
  "das",
  "geschichte",
  "geschichten",
  "kinder",
  "märchen",
  "hörspiel",
  "gute",
  "nacht",
  // Swedish
  "och",
  "för",
  "berättelse",
  "sagor",
  "godnattsaga",
  "barnen",
  "inte",
  "också",
  // Norwegian
  "fortelling",
  "fortellinger",
  "høytlesning",
  "gutten",
  "jenta",
  "kvelden",
];
