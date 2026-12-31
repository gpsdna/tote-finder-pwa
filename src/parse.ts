export interface ParsedItem {
  name: string
  quantity: number
}

export const MAX_QUANTITY = 9999

const clampQuantity = (n: number) => Math.min(MAX_QUANTITY, Math.max(1, Math.round(n) || 1))

function parseOne(raw: string): ParsedItem | null {
  const text = raw.replace(/^\s*[-•*–]\s+/, '').replace(/\s+/g, ' ').trim()
  if (!text) return null

  // "tape x3", "tape x 3" - but not "wood 2 x 4", which is a size.
  const after = text.match(/^(.*\S)\s+[x×]\s?(\d{1,4})$/i)
  if (after && !/(^|\s)\d+$/.test(after[1])) {
    return { name: after[1], quantity: clampQuantity(Number(after[2])) }
  }
  // "3x tape", "3 x tape" - but not "2x4 lumber".
  const before = text.match(/^(\d{1,4})\s?[x×]\s+(\D.*)$/i)
  if (before) return { name: before[2], quantity: clampQuantity(Number(before[1])) }

  return { name: text, quantity: 1 }
}

/** Turns "tape x3, scissors" (commas or new lines) into separate items. */
export function parseItems(text: string): ParsedItem[] {
  return text
    .split(/[,\n\r]+/)
    .map(parseOne)
    .filter((p): p is ParsedItem => p !== null)
}
