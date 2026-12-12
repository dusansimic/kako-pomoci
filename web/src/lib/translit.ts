// Serbian transliteration: Latin <-> Cyrillic.
//
// cyrToLat is exact. latToCyr handles the digraphs lj, nj, dž (all capitalizations).
// latToCyr leaves URLs, e-mail addresses and words with the letters x, w, q, y unchanged
// (these letters are not in the Serbian alphabet, so such words are foreign).

export type Script = "sr-Latn" | "sr-Cyrl"

const LAT_TO_CYR: Record<string, string> = {
  a: "а",
  b: "б",
  c: "ц",
  č: "ч",
  ć: "ћ",
  d: "д",
  đ: "ђ",
  e: "е",
  f: "ф",
  g: "г",
  h: "х",
  i: "и",
  j: "ј",
  k: "к",
  l: "л",
  m: "м",
  n: "н",
  o: "о",
  p: "п",
  r: "р",
  s: "с",
  š: "ш",
  t: "т",
  u: "у",
  v: "в",
  z: "з",
  ž: "ж",
}

const CYR_TO_LAT: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  ђ: "đ",
  е: "e",
  ж: "ž",
  з: "z",
  и: "i",
  ј: "j",
  к: "k",
  л: "l",
  љ: "lj",
  м: "m",
  н: "n",
  њ: "nj",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  ћ: "ć",
  у: "u",
  ф: "f",
  х: "h",
  ц: "c",
  ч: "č",
  џ: "dž",
  ш: "š",
}

// Matches the parts that must stay unchanged: URLs and e-mail addresses.
const PROTECTED_RE =
  /(?:https?:\/\/|www\.)[^\s<>"']+|[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu

const WORD_RE = /\p{L}+/gu
const FOREIGN_LETTER_RE = /[xwqy]/i

function isUpper(ch: string): boolean {
  return ch !== ch.toLowerCase()
}

function convertWordToCyr(word: string): string {
  if (FOREIGN_LETTER_RE.test(word)) return word
  const lower = word.toLowerCase()
  let out = ""
  let i = 0
  while (i < word.length) {
    const pair = lower.slice(i, i + 2)
    if (pair === "lj" || pair === "nj" || pair === "dž") {
      const cyr = pair === "lj" ? "љ" : pair === "nj" ? "њ" : "џ"
      out += isUpper(word[i]) ? cyr.toUpperCase() : cyr
      i += 2
      continue
    }
    const cyr = LAT_TO_CYR[lower[i]]
    if (cyr === undefined) {
      out += word[i]
    } else {
      out += isUpper(word[i]) ? cyr.toUpperCase() : cyr
    }
    i += 1
  }
  return out
}

function convertPlainToCyr(text: string): string {
  return text.replace(WORD_RE, convertWordToCyr)
}

/** latToCyr converts Serbian Latin text to Cyrillic. */
export function latToCyr(text: string): string {
  if (!text) return text
  let out = ""
  let last = 0
  for (const match of text.matchAll(PROTECTED_RE)) {
    const start = match.index
    out += convertPlainToCyr(text.slice(last, start)) + match[0]
    last = start + match[0].length
  }
  return out + convertPlainToCyr(text.slice(last))
}

/** cyrToLat converts Serbian Cyrillic text to Latin. */
export function cyrToLat(text: string): string {
  if (!text) return text
  let out = ""
  const chars = Array.from(text)
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    const lower = ch.toLowerCase()
    const lat = CYR_TO_LAT[lower]
    if (lat === undefined) {
      out += ch
      continue
    }
    if (!isUpper(ch)) {
      out += lat
      continue
    }
    if (lat.length === 1) {
      out += lat.toUpperCase()
      continue
    }
    // Digraph letters: Љ -> Lj or LJ, Њ -> Nj or NJ, Џ -> Dž or DŽ.
    const next = chars[i + 1]
    const nextIsUpper =
      next !== undefined && /\p{L}/u.test(next) && isUpper(next)
    const prev = chars[i - 1]
    const prevIsUpper =
      prev !== undefined && /\p{L}/u.test(prev) && isUpper(prev)
    out +=
      nextIsUpper || (prevIsUpper && next === undefined)
        ? lat.toUpperCase()
        : lat[0].toUpperCase() + lat.slice(1)
  }
  return out
}

/** toScript converts text of any Serbian script to the selected script. */
export function toScript(text: string, script: Script): string {
  return script === "sr-Cyrl" ? latToCyr(text) : cyrToLat(text)
}
