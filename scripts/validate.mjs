import { readFileSync, readdirSync, statSync } from 'node:fs'
import { deepStrictEqual, ok } from 'node:assert/strict'
import Ajv from 'ajv'
import addFormats from 'ajv-formats'

const read = (path) => JSON.parse(readFileSync('data/' + path, 'utf8'))
const ajv = new Ajv({ allErrors: true })
addFormats(ajv)
const validate = ajv.compile(read('day.schema.json'))
const entries = read('manifest.json')
ok(entries.length)
const dates = readdirSync('data/days')
  .filter((n) => n.endsWith('.json'))
  .sort()
  .map((n) => n.slice(0, -5))
deepStrictEqual(
  entries.map((e) => e.date),
  dates,
  '索引和课程文件须按日期一一对应',
)
for (const entry of entries) {
  const day = read('days/' + entry.date + '.json')
  ok(validate(day), entry.date + ' ' + ajv.errorsText(validate.errors))
  const { date, title, theme, recommendedLevel, listening, phrases, vocab, writing } = day
  deepStrictEqual({ date, title, theme, recommendedLevel }, entry)
  deepStrictEqual([...new Set(listening.map((s) => s.level))].sort(), [
    'L1',
    'L2',
    'L3',
    'L4',
    'L5',
  ])
  const terms = [...phrases.map((x) => x.phrase), ...vocab.map((x) => x.word)]
  for (const level of ['L1', 'L2', 'L3', 'L4', 'L5']) {
    ok(listening.filter((s) => s.level === level).length <= 2, date + ' 每档最多两句')
  }
  ok(terms.length === new Set(terms).size, date + ' 重复词条')
  const extra = day.extraPool
  // P0 and P1 packs can gain an extra pool without changing the original exercises.
  if (day.sceneId) {
    ok(extra, date + ' 新课缺少备用池')
    ok(
      phrases.length >= 8 && phrases.length <= 10 && vocab.length >= 12 && vocab.length <= 15,
      date + ' 正式课程规模',
    )
    ok(
      vocab.every((v) => v.family?.length >= 2 && v.contrast),
      date + ' 缺少词族或辨析',
    )
    ok(
      [...phrases, ...extra.phrases].every((p) => p.soundTip && p.upgrade),
      date + ' 缺少表达升级或听辨提示',
    )
  }
  if (extra) {
    const all = [...phrases, ...extra.phrases]
    ok(
      new Set(all.map((x) => x.phrase.toLowerCase())).size === all.length,
      date + ' 备用池出现重复短语',
    )
    const sentences = [...listening, ...extra.listening]
    ok(
      new Set(sentences.map((x) => x.text.toLowerCase())).size === sentences.length,
      date + ' 备用池出现重复听力',
    )
    const examples = [...listening.map((s) => s.text), day.speaking.sample, writing.sample]
    const normalize = (s) =>
      ' ' +
      s
        .toLowerCase()
        .replace(/[^a-z0-9']+/g, ' ')
        .trim() +
      ' '
    if (day.sceneId)
      ok(
        phrases.filter((p) => examples.some((s) => normalize(s).includes(normalize(p.phrase))))
          .length >= 3,
        date + ' 词块复现不足',
      )
  }
  for (const { phrase, example } of [...phrases, ...(extra?.phrases ?? [])])
    ok(example.toLowerCase().includes(phrase.toLowerCase()), phrase)
  for (const target of writing.targets) {
    ok(
      terms.includes(target) && writing.sample.toLowerCase().includes(target.toLowerCase()),
      target,
    )
  }
  for (const { text, keywords, newWords, audio, subtitles } of [
    ...listening,
    ...(extra?.listening ?? []),
  ]) {
    for (const key of keywords) ok(text.toLowerCase().includes(key.toLowerCase()), key)
    for (const word of newWords || []) ok(text.toLowerCase().includes(word.toLowerCase()), word)
    if (audio && !audio.startsWith('https://')) ok(statSync(audio).size > 0)
    for (const s of subtitles || []) ok(s.end > s.start, '字幕时间范围无效')
  }
}
console.log('Validated ' + dates.length + ' lesson packs.')
