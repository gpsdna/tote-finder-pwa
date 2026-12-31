import type { Item, Tote } from './types'

export interface Hit {
  item: Item
  tote: Tote
}

export interface SearchResult {
  /** Confident matches: the answer is "yes". */
  yes: Hit[]
  /** Possible matches: typos, word fragments, or words found only in notes. */
  maybe: Hit[]
  /** Totes whose own name or number matches. */
  totes: Tote[]
}

const FILLER = new Set(
  'a an the any some my our do does did i we have has got own need find where wheres is are there in which tote totes bin of for and with'.split(' '),
)

const IRREGULAR: Record<string, string> = {
  mice: 'mouse', geese: 'goose', feet: 'foot', teeth: 'tooth', men: 'man', women: 'woman',
  children: 'child', people: 'person', dice: 'die',
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’‘`]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

function queryTokens(query: string): string[] {
  const all = tokenize(query)
  const useful = all.filter((t) => !FILLER.has(t))
  return useful.length ? useful : all
}

/** Every form a word might take once a plural ending is removed. */
function forms(word: string): string[] {
  const out = [word]
  if (IRREGULAR[word]) out.push(IRREGULAR[word])
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) {
    out.push(word.slice(0, -1))
    if (/(s|x|z|ch|sh|o)es$/.test(word)) out.push(word.slice(0, -2))
    if (word.length > 4 && word.endsWith('ies')) out.push(word.slice(0, -3) + 'y')
    if (word.length > 4 && word.endsWith('ves')) out.push(word.slice(0, -3) + 'f', word.slice(0, -3) + 'fe')
  }
  return out
}

const sameWord = (a: string, b: string) => {
  if (a === b) return true
  const fb = forms(b)
  return forms(a).some((f) => fb.includes(f))
}

/** Edit distance where swapping two neighbouring letters counts as one slip. */
export function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 0; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
      }
    }
  }
  return d[a.length][b.length]
}

function isTypo(a: string, b: string): boolean {
  if (/\d/.test(a) || a.length < 4 || b.length < 4) return false
  const allowed = Math.max(a.length, b.length) >= 8 ? 2 : 1
  if (Math.abs(a.length - b.length) > allowed + 1) return false
  return forms(a).some((x) => forms(b).some((y) => y.length > 2 && distance(x, y) <= allowed))
}

// How well one searched word fits one saved word.
const EXACT = 5
const STARTS = 4
const SHORT_START = 3
const INSIDE = 2
const TYPO = 1

function wordScore(q: string, word: string): number {
  if (sameWord(q, word)) return EXACT
  if (q.length >= 2 && word.startsWith(q)) return q.length >= 4 ? STARTS : SHORT_START
  if (q.length >= 3 && word.includes(q)) return INSIDE
  // "flashlights" should still find "flash" style fragments of the plural
  if (forms(q).some((f) => f.length >= 4 && word.includes(f))) return INSIDE
  if (isTypo(q, word)) return TYPO
  return 0
}

/** "flash light" is the same thing as "flashlight", in either direction. */
function joinedMatch(q: string[], words: string[]): boolean {
  const joined = q.join('')
  if (joined.length < 4) return false
  for (let i = 0; i < words.length; i++) {
    let run = ''
    for (let j = i; j < words.length && run.length < joined.length + 2; j++) {
      run += words[j]
      if ((q.length > 1 || j > i) && sameWord(joined, run)) return true
    }
  }
  return false
}

/** The weakest word decides: every searched word has to be found. */
function score(q: string[], words: string[]): number {
  if (!q.length || !words.length) return 0
  const s = Math.min(...q.map((t) => Math.max(...words.map((w) => wordScore(t, w)))))
  return s < EXACT && joinedMatch(q, words) ? EXACT : s
}

export function search(query: string, totes: Tote[], items: Item[]): SearchResult {
  const empty: SearchResult = { yes: [], maybe: [], totes: [] }
  const q = queryTokens(query)
  if (!q.length) return empty

  const byId = new Map(totes.map((t) => [t.id, t]))
  const scored: (Hit & { s: number; extra: number })[] = []
  for (const item of items) {
    const tote = byId.get(item.toteId)
    if (!tote) continue
    const words = tokenize(item.name)
    let s = score(q, words)
    if (s < STARTS && item.notes) {
      const withNotes = score(q, [...words, ...tokenize(item.notes)])
      if (withNotes >= STARTS) s = Math.max(s, SHORT_START)
    }
    if (s) scored.push({ item, tote, s, extra: words.length - q.length })
  }
  scored.sort(
    (a, b) =>
      b.s - a.s ||
      Number(a.item.takenOut) - Number(b.item.takenOut) ||
      a.extra - b.extra ||
      a.tote.number - b.tote.number ||
      a.item.name.localeCompare(b.item.name),
  )

  const strip = ({ item, tote }: Hit): Hit => ({ item, tote })
  const yes = scored.filter((h) => h.s >= STARTS)
  // With a real answer in hand, guesses about typos are only noise.
  const maybe = scored.filter((h) => h.s < STARTS && (h.s > TYPO || !yes.length))

  const number = q.length === 1 && /^\d+$/.test(q[0]) ? Number(q[0]) : null
  const matchingTotes = totes.filter(
    (t) => t.number === number || score(q, tokenize(t.name)) >= SHORT_START,
  )
  return { yes: yes.map(strip), maybe: maybe.map(strip), totes: matchingTotes }
}

const where = (t: Tote) => (t.location ? ` (${t.location})` : '')

export interface Answer {
  kind: 'yes' | 'maybe' | 'no'
  text: string
}

/** The one-line, plain-English answer. */
export function answer(result: SearchResult): Answer {
  const { yes, maybe, totes } = result
  if (yes.length) {
    const inside = yes.filter((h) => !h.item.takenOut)
    if (!inside.length) {
      const t = yes[0].tote
      return { kind: 'yes', text: `Yes, but it’s taken out of tote ${t.number}${where(t)}` }
    }
    const unique = [...new Map(inside.map((h) => [h.tote.id, h.tote])).values()]
    if (unique.length === 1) {
      return { kind: 'yes', text: `Yes, in tote ${unique[0].number}${where(unique[0])}` }
    }
    const nums = unique.map((t) => t.number).sort((a, b) => a - b)
    const list =
      nums.length > 4
        ? `${nums.length} different totes`
        : `totes ${nums.slice(0, -1).join(', ')} and ${nums[nums.length - 1]}`
    return { kind: 'yes', text: `Yes, in ${list}` }
  }
  if (maybe.length) {
    const names = new Set(maybe.map((h) => h.item.name.toLowerCase()))
    return {
      kind: 'maybe',
      text: names.size === 1 ? `Maybe. Did you mean “${maybe[0].item.name}”?` : 'Maybe. Is it one of these?',
    }
  }
  if (totes.length) return { kind: 'maybe', text: 'No item by that name, but a tote matches' }
  return { kind: 'no', text: 'Not in any tote you’ve listed' }
}
