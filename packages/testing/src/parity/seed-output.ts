export interface SeededPage {
  slug: string
  id: number
  url: string
  pattern: string
}

export interface SeedOutput {
  stylesheet: string
  frontTemplate: string
  pages: SeededPage[]
}

const BEGIN = 'PARITY_JSON_BEGIN'
const END = 'PARITY_JSON_END'

/** Returns the JSON object printed between the PARITY_JSON markers by the seed script. */
export function parseSeedOutput(stdout: string): SeedOutput {
  const start = stdout.indexOf(BEGIN)
  const end = stdout.indexOf(END, start + BEGIN.length)
  if (start === -1 || end === -1) {
    throw new Error('Parity seed output had no PARITY_JSON_BEGIN/END block')
  }
  return JSON.parse(stdout.slice(start + BEGIN.length, end).trim()) as SeedOutput
}
