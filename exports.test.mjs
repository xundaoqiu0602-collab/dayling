import { test } from 'node:test'
import assert from 'node:assert/strict'
import { studied, sourceDates, markdown, notebook, correctionPrompt } from '../src/lib/exports.ts'
import { initial, blank, restore } from '../src/lib/storage.ts'
import { adapt } from '../src/lib/adaptiveListening.ts'
import { deliver } from '../src/lib/share.ts'
import lesson from '../data/days/2026-12-26.json' with { type: 'json' }
import previous from '../data/days/2026-12-25.json' with { type: 'json' }

const attempt = {
  level: 'L2',
  accuracy: 0.8,
  peeked: true,
  replays: 2,
  answer: 'I never take the subway.',
  text: lesson.listening[1].text,
  rate: 0.75,
  mode: '整句',
}
const personal = {
  ...blank(),
  notes: '表达替换\n下一行',
  transcript: 'I take the train.',
  writing: 'My draft.',
  checks: [2],
  attempts: [attempt],
}

test('Notion 属性、表格转义、多行笔记、错句和自检状态', () => {
  const copy = structuredClone(lesson)
  copy.phrases[0].tip = 'A | B\nC'
  copy.sources = [
    { name: 'Example', author: 'Author', license: 'CC BY', url: 'https://example.org/' },
  ]
  const md = markdown(copy, personal)
  for (const t of [
    copy.date,
    copy.title,
    copy.theme,
    copy.recommendedLevel,
    'CET-6 / IELTS',
    '| 单词 | 音标',
    '| 表达 | 类型',
    'A \\| B C',
    personal.notes,
    personal.transcript,
    personal.writing,
    attempt.answer,
    attempt.text,
    '- [x] ' + copy.writing.checklist[2],
    '- [ ] ' + copy.writing.checklist[1],
    'Author',
    'CC BY',
  ])
    assert.ok(md.includes(t), t)
  assert.equal(md.includes('undefined'), false)
})

test('近 7 天按当地日历算，跨年排除提前生成的次日课，全部已学包含仅写笔记的日期', () => {
  const entries = ['2026-12-25', '2026-12-26', '2026-12-29', '2027-01-01', '2027-01-02'].map(
    (date) => ({ date }),
  )
  const u = initial()
  u.days = {
    '2026-12-20': personal,
    '2026-12-29': blank(),
    '2026-12-31': { ...blank(), notes: '仅有笔记' },
  }
  assert.deepEqual(sourceDates('today', entries, u, '2027-01-01'), ['2027-01-01'])
  assert.deepEqual(sourceDates('week', entries, u, '2027-01-01'), [
    '2026-12-26',
    '2026-12-29',
    '2026-12-31',
    '2027-01-01',
  ])
  assert.deepEqual(sourceDates('all', entries, u, '2027-01-01'), ['2026-12-20', '2026-12-31'])
  assert.equal(studied({ ...blank(), notes: '   ' }), false)
})

test('Notebook 按日期分节，纯文本无表格和按钮，旧日课程未缓存时仍导出笔记和错题', () => {
  const rows = [
    { date: lesson.date, lesson, progress: personal },
    { date: previous.date, lesson: previous },
    { date: '2026-12-10', progress: { ...personal, notes: '旧日自查' } },
  ]
  const txt = notebook(rows)
  assert.ok(
    txt.indexOf('旧日自查') < txt.indexOf(previous.date) &&
      txt.indexOf(previous.date) < txt.indexOf(lesson.date),
  )
  for (const item of [
    personal.notes,
    personal.writing,
    personal.transcript,
    attempt.answer,
    lesson.speaking.topic,
    previous.writing.sample,
  ])
    assert.ok(txt.includes(item))
  assert.doesNotMatch(txt, /导出 Markdown|查看答案|\| --- |^## /m)
  assert.match(notebook(rows, 'md'), /^# 2026-12-10/)
  assert.equal(notebook([]), '')
})

test('两类批改提示含双考目标、题目、当天词块及对应稿件', () => {
  for (const mode of ['speaking', 'writing']) {
    const prompt = correctionPrompt(lesson, personal, mode)
    for (const value of [
      'CET-6',
      'IELTS',
      ...lesson.writing.targets,
      mode === 'speaking' ? lesson.speaking.topic : lesson.writing.task,
      mode === 'speaking' ? personal.transcript : personal.writing,
    ])
      assert.ok(prompt.includes(value))
    assert.equal(prompt.includes(personal.notes), false)
  }
})

test('调档依据和原始记录可随旧版 JSON 一起迁移', () => {
  const history = [attempt, attempt, { ...attempt, peeked: false }]
  const stats = adapt(history)
  assert.equal(stats.peeks, 2)
  assert.equal(stats.action, '降级')
  assert.match(stats.reason, /提前看原文/)
  const u = restore(
    JSON.stringify({
      ...initial(),
      history,
      days: { [lesson.date]: personal },
      nextLevel: stats.level,
    }),
  )
  assert.equal(u.nextLevel, 'L1')
  assert.deepEqual(adapt(u.history), stats)
  const good = { ...attempt, accuracy: 1, replays: 0, peeked: false }
  assert.equal(adapt([good, good, good]).action, '升级')
  const slow = { ...good, replays: 2 }
  assert.match(adapt([slow, slow, slow]).reason, /重播/)
})

const file = { name: 'Dayling-测试.md', content: '你好，Dayling', mime: 'text/markdown' }
test('原生文件分享保留名称与内容，取消分享不再触发自动下载', async () => {
  let saves = 0
  const api = {
    canShare: () => true,
    share: async ({ files }) => {
      assert.equal(files[0].name, file.name)
      assert.equal(await files[0].text(), file.content)
    },
  }
  assert.match((await deliver(file, 'share', () => saves++, api)).message, /系统分享/)
  api.share = async () => {
    throw new DOMException('cancel', 'AbortError')
  }
  assert.match((await deliver(file, 'share', () => saves++, api)).message, /取消/)
  assert.equal(saves, 0)
})
test('不支持文件分享或分享失败时降级下载，剪贴板被拒时提供人工复制', async () => {
  const saved = []
  for (const api of [
    {},
    { canShare: () => false, share: async () => {} },
    {
      canShare: () => true,
      share: async () => {
        throw Error()
      },
    },
  ]) {
    const result = await deliver(file, 'share', (f) => saved.push(f), api)
    assert.match(result.message, /下载/)
  }
  assert.deepEqual(saved, [file, file, file])
  let copied = ''
  await deliver(
    file,
    'share',
    () => {
      throw Error()
    },
    {
      clipboard: {
        writeText: async (s) => {
          copied = s
        },
      },
    },
  )
  assert.equal(copied, file.content)
  assert.equal((await deliver(file, 'copy', () => {}, {})).manual, true)
})
