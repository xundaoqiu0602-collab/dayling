export const levels = ['L1', 'L2', 'L3', 'L4', 'L5'] as const
export type Level = (typeof levels)[number]
export const rates = [0.75, 0.85, 1, 1.15] as const
export type IndexEntry = {
  date: string
  title: string
  theme: string
  recommendedLevel: Level
}
export type Vocab = {
  family?: string[]
  contrast?: string
  word: string
  phonetic: string
  meaning: string
  example: string
  collocations: string[]
  source: 'CET-6' | 'IELTS'
}
export type Phrase = {
  upgrade?: { basic: string; advanced: string }
  soundTip?: string
  exampleZh?: string
  phrase: string
  meaning: string
  example: string
  tip: string
  kind: '搭配' | '短语动词'
}
export type Sentence = {
  level: Level
  text: string
  zh: string
  keywords: string[]
  newWords?: string[]
  structure?: string
  audio: string | null
  subtitles?: { start: number; end: number; text: string }[]
}
export type Day = IndexEntry & {
  sceneId?: string
  category?: string
  extraPool?: { listening: Sentence[]; phrases: Phrase[] }
  sources?: { name: string; url: string; author: string; license: string }[]
  vocab: Vocab[]
  phrases: Phrase[]
  listening: Sentence[]
  speaking: {
    part: 1 | 2
    topic: string
    points: string[]
    chunks: string[]
    sample: string
  }
  writing: {
    task: string
    targets: [string, string, string]
    sample: string
    checklist: string[]
  }
}
