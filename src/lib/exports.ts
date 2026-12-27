import type { Day, IndexEntry } from './types.ts'
import type { Progress, UserData } from './storage.ts'
import type { Attempt } from './adaptiveListening.ts'
import { choices } from './fsrs.ts'

export const scopeLabels = { today: '仅今日', week: '近 7 天', all: '全部已学' } as const
export type Scope = keyof typeof scopeLabels
export type DocumentPart = {
  date: string
  lesson?: Day
  progress?: Progress
}

export function studied(p: Progress | undefined) {
  return (
    !!p &&
    Boolean(
      p.attempts.length ||
      p.extra?.length ||
      p.warmed?.length ||
      p.quiz?.length ||
      p.learned.length ||
      p.writing.trim() ||
      p.notes.trim() ||
      p.checks.length ||
      p.transcript.trim() ||
      p.recorded,
    )
  )
}

// Work with calendar days, including at month boundaries and across daylight saving time.
export function sourceDates(scope: Scope, entries: IndexEntry[], user: UserData, today: string) {
  const from = new Date(today + 'T00:00:00Z')
  from.setUTCDate(from.getUTCDate() - 6)
  const start = from.toISOString().slice(0, 10)
  const learned = Object.keys(user.days).filter((date) => studied(user.days[date]))
  if (scope === 'all') return learned.sort()
  const dates = [...new Set([...entries.map((e) => e.date), ...learned])]
  return dates.filter((date) => date <= today && date >= (scope === 'today' ? today : start)).sort()
}

const cell = (s: string) =>
  s.trim().replaceAll('\\', '\\\\').replaceAll('|', '\\|').replace(/\r?\n/g, ' ')
const table = (header: string[], rows: string[][]) =>
  [header, header.map(() => '---'), ...rows]
    .map((row) => '| ' + row.map(cell).join(' | ') + ' |')
    .join('\n')
const percent = (n: number) => Math.round(n * 100) + '%'
function extraRecords(p?: Progress) {
  return p?.extra
    ?.map(({ mode, source, grade, answer, attempt: a, item, credit, included }) =>
      [
        [
          mode,
          source,
          a ? percent(a.accuracy) : choices.find((c) => c[0] === grade)?.[1],
          grade <= 2 ? '待复习' : '',
        ]
          .filter(Boolean)
          .join(' · '),
        item.front,
        item.back,
        mode === '短语' ? item.example : '',
        '我的作答　' + answer,
        a
          ? [
              a.level,
              a.rate + '×',
              '重播 ' + a.replays + ' 次',
              a.peeked ? '看过原文' : '未看原文',
              included ? '计入调档' : '独立加练',
            ].join(' · ')
          : '',
        credit,
      ]
        .filter(Boolean)
        .join('\n'),
    )
    .join('\n\n')
}
function quizRecords(p?: Progress) {
  return p?.quiz
    ?.map((x) => x.term + '　' + (x.correct ? '正确' : '我的作答　' + x.answer))
    .join('\n')
}
function attempts(rows: Attempt[]) {
  return rows
    .map((a) =>
      [
        [
          a.level,
          a.mode,
          percent(a.accuracy),
          a.rate + '×',
          '重播 ' + a.replays + ' 次',
          a.peeked ? '提前看过原文' : '未提前看原文',
        ].join(' · '),
        '原句　' + a.text,
        '我的答案　' + a.answer,
      ].join('  \n'),
    )
    .join('\n\n')
}
const attribution = (d: Day) =>
  d.sources?.map((s) => [s.name, s.author, s.license, s.url].join(' · ')).join('\n\n')

export function markdown(d: Day, p: Progress) {
  const { speaking: s, writing: w } = d
  const wrong = p.attempts.filter((a) => a.accuracy < 1 || a.peeked)
  const correct = p.attempts.filter((a) => a.accuracy === 1 && !a.peeked)
  return (
    [
      '# ' + d.theme + ' · ' + d.title,
      [
        '日期　' + d.date,
        '主题　' + d.theme,
        '课程难度　' + d.recommendedLevel,
        '标签　CET-6 / IELTS',
      ].join('  \n'),
      '## 个人补充笔记',
      p.notes || '暂无记录',
      '## 核心词汇',
      table(
        ['单词', '音标', '释义', '搭配', '例句', '考试', '词族', '辨析与替换'],
        d.vocab.map((x) => [
          x.word,
          x.phonetic,
          x.meaning,
          x.collocations.join(' / '),
          x.example,
          x.source,
          x.family?.join(' / ') || '',
          x.contrast || '',
        ]),
      ),
      '## 高频短语与搭配',
      table(
        ['表达', '类型', '含义', '语境例句', '用法提示', '表达升级', '听辨提示'],
        d.phrases.map((x) => [
          x.phrase,
          x.kind,
          x.meaning,
          x.example,
          x.tip,
          x.upgrade ? x.upgrade.basic + ' → ' + x.upgrade.advanced : '',
          x.soundTip || '',
        ]),
      ),
      '## 分级听力',
      ...d.listening.map(
        (x) =>
          '### ' +
          x.level +
          '\n\n' +
          x.text +
          '\n\n' +
          x.zh +
          '\n\n关键词　' +
          x.keywords.join(' / '),
      ),
      '### 错听句与提示后作答',
      attempts(wrong) || '暂无记录',
      ...(correct.length ? ['### 独立听写正确', attempts(correct)] : []),
      '## IELTS Speaking Part ' + s.part,
      s.topic,
      '### 表达框架',
      s.points.map((x, i) => i + 1 + '. ' + x).join('\n'),
      '建议词块　' + s.chunks.join(' / '),
      '### 我的转写',
      p.transcript || '暂无记录',
      '### 参考表达',
      s.sample,
      '## 写作微练习',
      w.task,
      '目标词块　' + w.targets.join(' / '),
      '### 写作草稿',
      p.writing || '暂无记录',
      '### 自检',
      w.checklist.map((x, i) => '- [' + (p.checks.includes(i) ? 'x' : ' ') + '] ' + x).join('\n'),
      '### 参考范文',
      w.sample,
      ...(p.quiz?.length ? ['## 闭卷填空自测', quizRecords(p)] : []),
      '## 今日加练记录',
      extraRecords(p) || '暂无记录',
      ...(d.sources?.length ? ['## 资料与许可', attribution(d)] : []),
    ].join('\n\n') + '\n'
  )
}

export function notebook(parts: DocumentPart[], format: 'md' | 'txt' = 'txt') {
  const heading = (s: string, sub = false) => (format === 'md' ? (sub ? '## ' : '# ') : '') + s
  return (
    [...parts]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(({ date, lesson: d, progress: p }) => {
        const lines = [
          heading([date, d?.theme, d?.title, d?.recommendedLevel].filter(Boolean).join('  ')),
        ]
        function section(title: string, content?: string) {
          if (content?.trim()) lines.push(heading(title, true) + '\n' + content.trim())
        }
        section('个人笔记', p?.notes)
        section('今日加练记录', extraRecords(p))
        section('闭卷填空自测', quizRecords(p))
        section(
          '错听与复听',
          p?.attempts
            .filter((a) => a.accuracy < 1 || a.peeked)
            .map((a) =>
              [
                a.level +
                  ' ' +
                  a.mode +
                  ' ' +
                  percent(a.accuracy) +
                  (a.peeked ? ' 提前查看原文' : ''),
                '原句　' + a.text,
                '作答　' + a.answer,
              ].join('\n'),
            )
            .join('\n\n'),
        )
        if (d) {
          section(
            '词汇',
            d.vocab
              .map((x) =>
                [
                  x.word + '　' + x.meaning + '　' + x.collocations.join(' / '),
                  x.example,
                  x.family?.join(' / '),
                  x.contrast,
                ]
                  .filter(Boolean)
                  .join('\n'),
              )
              .join('\n\n'),
          )
          section(
            '短语与搭配',
            d.phrases
              .map((x) =>
                [
                  x.phrase + '　' + x.meaning,
                  x.example,
                  x.tip,
                  x.upgrade && x.upgrade.basic + ' → ' + x.upgrade.advanced,
                  x.soundTip,
                ]
                  .filter(Boolean)
                  .join('\n'),
              )
              .join('\n\n'),
          )
          section('精听', d.listening.map((x) => x.level + ' ' + x.text + '\n' + x.zh).join('\n\n'))
          section(
            '口语话题',
            [d.speaking.topic, ...d.speaking.points, d.speaking.chunks.join(' / ')].join('\n'),
          )
        } else {
          section('已学词汇与短语', p?.learned.join(' / '))
          section(
            '其他听写',
            p?.attempts
              .filter((a) => a.accuracy === 1 && !a.peeked)
              .map((a) => a.text)
              .join('\n'),
          )
        }
        section('我的转写', p?.transcript)
        section('口语参考', d?.speaking.sample)
        if (d) section('写作要求', d.writing.task + '\n' + d.writing.targets.join(' / '))
        section('我的写作', p?.writing)
        section('写作参考', d?.writing.sample)
        if (d) section('资料与许可', attribution(d))
        return lines.join('\n\n')
      })
      .join('\n\n\n')
      .trimEnd() + (parts.length ? '\n' : '')
  )
}

export function correctionPrompt(day: Day, p: Progress, mode: 'speaking' | 'writing') {
  const s = day.speaking,
    w = day.writing
  return [
    '我的目标是大学英语六级（CET-6）和雅思（IELTS）。请用中文反馈，修改建议给出英文例句。',
    day.date + ' ' + day.theme + ' / ' + day.title,
    '当天目标词块：' + w.targets.join(', '),
    ...(mode === 'speaking'
      ? [
          '请作为 IELTS Speaking Part ' +
            s.part +
            ' 教练，根据转写稿批改，不要推断发音、语速或音素得分。',
          s.topic,
          ...s.points,
          '推荐口语表达：' + s.chunks.join(', '),
          '请检查连贯性、语法和搭配，指出哪些目标词块能自然融入，不要强塞。给出保留原意的自然口语版本。',
          '我的转写',
          p.transcript,
        ]
      : [
          '请根据本题所属考试要求逐句批改，检查当天三个目标词块是否准确使用，引用原句解释修改原因并给出保留原意的改写。',
          w.task,
          ...w.checklist,
          '我的作答',
          p.writing,
        ]),
  ].join('\n')
}
