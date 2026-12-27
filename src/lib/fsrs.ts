import { createEmptyCard, fsrs, Rating, type Card, type Grade } from 'ts-fsrs'

const scheduler = fsrs({ enable_fuzz: false })
export const choices = [
  [Rating.Again, '忘记'],
  [Rating.Hard, '模糊'],
  [Rating.Good, '认识'],
  [Rating.Easy, '熟练'],
] as const
export type { Grade }
export type Material = {
  date: string
  kind: '短语' | '单词' | '错句'
  front: string
  back: string
  example: string
  audio: string | null
}
type SavedCard = Omit<Card, 'due' | 'last_review'> & { due: number; last_review?: number }
export type Review = Material & { card: SavedCard }
export const identity = (m: Material) => m.kind + ':' + m.front.toLowerCase()

function save(card: Card): SavedCard {
  return { ...card, due: card.due.getTime(), last_review: card.last_review?.getTime() }
}

export function queue(deck: Review[], item: Material, now = Date.now()) {
  const existing = deck.find((x) => identity(x) === identity(item))
  // Repeating a mistake reopens the card without wiping its memory history.
  const card = existing
    ? { ...existing.card, due: Math.min(existing.card.due, now) }
    : save(createEmptyCard(now))
  return [...deck.filter((x) => x !== existing), { ...item, card }]
}

export function rateCard(deck: Review[], item: Material, grade: Grade, now = Date.now()) {
  const existing = deck.find((x) => identity(x) === identity(item))
  const result = scheduler.next(existing?.card ?? createEmptyCard(now), now, grade)
  return [...deck.filter((x) => x !== existing), { ...item, card: save(result.card) }]
}

export const dueCards = (deck: Review[], now = Date.now()) =>
  deck.filter((x) => x.card.due <= now).sort((a, b) => a.card.due - b.card.due)
