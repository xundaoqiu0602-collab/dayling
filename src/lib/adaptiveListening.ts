import { levels, type Level } from './types.ts'

export type Attempt = {
  level: Level
  baseLevel?: Level
  accuracy: number
  replays: number
  peeked: boolean
  rate: number
  text: string
  answer: string
  mode: '整句' | '填空'
}

export function words(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replaceAll('’', "'")
      .match(/[a-z]+(?:'[a-z]+)*|\d+/g) ?? []
  )
}

// Word error rate counts omissions, insertions and substitutions. Ignore case and punctuation.
export function accuracy(reference: string, answer: string) {
  return compare(reference, answer).score
}

export function compare(reference: string, answer: string) {
  const a = words(reference),
    b = words(answer)
  // Break ties in favour of exact matches. The total bonus for all matching
  // words is always smaller than the cost of even one additional error.
  const cost = a.length + 1
  const diagonal = (i: number, j: number) => (a[i - 1] === b[j - 1] ? -1 : cost)
  const table = [Array.from({ length: b.length + 1 }, (_, j) => j * cost)]
  for (let i = 1; i <= a.length; i++) {
    const row = table[i - 1]
    const next = [i * cost]
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + cost, next[j - 1] + cost, row[j - 1] + diagonal(i, j))
    }
    table.push(next)
  }
  const edits: { got?: string; expected?: string }[] = []
  let i = a.length,
    j = b.length
  while (i || j) {
    if (i && j && table[i][j] === table[i - 1][j - 1] + diagonal(i, j)) {
      edits.push({ expected: a[--i], got: b[--j] })
    } else if (i && table[i][j] === table[i - 1][j] + cost) {
      edits.push({ expected: a[--i] })
    } else {
      edits.push({ got: b[--j] })
    }
  }
  const errors = edits.filter((e) => e.got !== e.expected).length
  const score = a.length ? Math.max(0, 1 - errors / a.length) : 0
  return { score, edits: edits.reverse() }
}

export function adapt(history: Attempt[]) {
  const recent = history.slice(-3)
  const current = recent.at(-1)!
  const avg = (fn: (a: Attempt) => number) => recent.reduce((s, a) => s + fn(a), 0) / recent.length
  const mean = avg((a) => a.accuracy),
    repeats = avg((a) => a.replays)
  const frequent = avg((a) => Number(a.peeked)) >= 2 / 3
  const ready = recent.length === 3
  const down = ready && (mean < 0.6 || frequent)
  const up = ready && !down && mean >= 0.85 && repeats <= 1
  const baseLevel = current.baseLevel ?? current.level
  const index = levels.indexOf(baseLevel)
  const level = levels[Math.max(0, Math.min(4, index + Number(up) - Number(down)))]
  const recheck = current.accuracy < 1 || current.peeked || down
  const peeks = recent.filter((a) => a.peeked).length
  const reason = !ready
    ? '还需 ' + (3 - recent.length) + ' 次练习才能自动调档。'
    : down
      ? [mean < 0.6 ? '平均正确率低于 60%' : '', frequent ? '至少两次提前看原文' : '']
          .filter(Boolean)
          .join('，')
      : up
        ? '正确率达到 85%，平均重播不超过 1 次'
        : mean < 0.85
          ? '平均正确率在 60% 至 85% 之间'
          : '平均重播超过 1 次'
  const action =
    level !== baseLevel ? (up ? '升级' : '降级') : up ? '已到最高档' : down ? '已到最低档' : '保持'
  return { level, baseLevel, recheck, mean, repeats, down, up, peeks, reason, action }
}
