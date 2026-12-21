// The words "Get started" knows bedtime lists by, in Danish and English, all in one place so the
// list can grow. A word of five letters or more also counts inside a longer word (Danish joins
// words: "godnathistorier"); a shorter one only as a word of its own; a phrase with a space
// anywhere in the name. Matching is on lower case; see start.ts. Claude AI, 2026-12-21.

/** words that say "for falling asleep" count double */
export const SLEEP_WORDS = [
  "godnat",
  "godnatsang",
  "sove",
  "sovetid",
  "søvn",
  "sengetid",
  "putte",
  "puttetid",
  "vuggevise",
  "vuggeviser",
  "falde i søvn",
  "hvid støj",
  "naturlyde",
  "bedtime",
  "sleep",
  "sleepy",
  "goodnight",
  "good night",
  "lullaby",
  "lullabies",
  "white noise",
  "nature sounds",
];

/** words that say "stories" or "calm" */
export const STORY_WORDS = [
  "historie",
  "historier",
  "eventyr",
  "fortælling",
  "fortællinger",
  "lydbog",
  "lydbøger",
  "højtlæsning",
  "oplæsning",
  "børnehistorier",
  "rolig",
  "rolige",
  "drømme",
  "story",
  "stories",
  "tales",
  "fairy",
  "audiobook",
  "calm",
  "dream",
  "dreams",
];
