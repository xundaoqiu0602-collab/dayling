import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  CheckCircle2,
  Copy,
  DatabaseBackup,
  Download,
  FileText,
  FileUp,
  LibraryBig,
  RefreshCw,
  Share2,
} from 'lucide-react'
import { blank, download, restore, today, type UserData } from '../lib/storage'
import {
  markdown,
  notebook,
  scopeLabels,
  sourceDates,
  studied,
  type DocumentPart,
  type Scope,
} from '../lib/exports'
import { deliver, type Feedback, type OutputFile } from '../lib/share'
import type { Day, IndexEntry } from '../lib/types'
import './export.css'

function Actions({ file }: { file: OutputFile }) {
  const [feedback, set] = useState<Feedback>()
  const [busy, pending] = useState(false)
  async function act(action: 'share' | 'download' | 'copy') {
    pending(true)
    try {
      set(await deliver(file, action, (f) => download(f.name, f.content, f.mime)))
    } finally {
      pending(false)
    }
  }
  return (
    <>
      <div className="delivery">
        <button disabled={busy} className="primary" onClick={() => act('share')}>
          <Share2 />
          分享文件
        </button>
        <button disabled={busy} className="secondary" onClick={() => act('copy')}>
          <Copy />
          复制
        </button>
        <button disabled={busy} className="secondary" onClick={() => act('download')}>
          <Download />
          下载
        </button>
      </div>
      {feedback && (
        <p role="status" className="file-feedback">
          {feedback.message}
        </p>
      )}
      {feedback?.manual && (
        <textarea
          readOnly
          aria-label="手动复制全文"
          value={file.content}
          rows={5}
          onFocus={(e) => e.target.select()}
        />
      )}
      <details className="preview">
        <summary>预览文件 · {file.name}</summary>
        <pre>{file.content}</pre>
      </details>
    </>
  )
}

type Personal = { user: UserData; save: (s: UserData, importing?: boolean) => boolean }

export function Backup({ user, save }: { user: UserData; save: Personal['save'] }) {
  const ref = useRef<HTMLInputElement>(null)
  const [status, set] = useState('')
  async function loadFile(file: File) {
    try {
      const data = restore(await file.text())
      if (
        !window.confirm(
          '用这份备份覆盖本机全部学习数据？含 ' +
            Object.keys(data.days).length +
            ' 天记录、' +
            data.deck.length +
            ' 张卡片。建议先导出当前备份。',
        )
      )
        return
      set(save(data, true) ? '已恢复备份' : '本机存储空间不足，未能导入')
    } catch {
      set('无法识别这份 JSON 备份，原数据已保留。')
    }
  }
  return (
    <section className="panel practice">
      <h2>
        <DatabaseBackup />
        全量备份与恢复
      </h2>
      <p className="muted">
        含个人笔记、作答、听力历史、调档设置、FSRS
        复习状态、加练记录和未完成的组。录音请单独下载。导入会替换本机记录。
      </p>
      <div className="flex gap-2 flex-wrap">
        <button
          className="primary grow"
          onClick={() => {
            try {
              download(
                'dayling-' + today() + '.json',
                JSON.stringify(user, null, 2),
                'application/json',
              )
              set('已请求下载 JSON 备份，请在下载记录中确认。')
            } catch {
              set('下载未成功，请尝试 Chrome 或 Edge。')
            }
          }}
        >
          <Download />
          导出 JSON 备份
        </button>
        <button className="secondary grow" onClick={() => ref.current?.click()}>
          <FileUp />
          导入 JSON 备份
        </button>
      </div>
      <input
        hidden
        ref={ref}
        type="file"
        accept="application/json,.json"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void loadFile(file)
          e.target.value = ''
        }}
      />
      {status && (
        <p role="status" className="file-feedback">
          {status}
        </p>
      )}
    </section>
  )
}

function Knowledge({ day, entries, user }: { day: Day; entries: IndexEntry[]; user: UserData }) {
  const [scope, setScope] = useState<Scope>('today')
  const [format, setFormat] = useState<'txt' | 'md'>('txt')
  const [parts, setParts] = useState<DocumentPart[]>()
  const [retry, refresh] = useState(0)
  const calendar = today()
  useEffect(() => {
    const controller = new AbortController()
    const dates = sourceDates(scope, entries, user, calendar)
    const known = new Set(entries.map((e) => e.date))
    setParts(undefined)
    // Throttle archive reads and finish preparing the document before Web Share's user gesture.
    const rows: DocumentPart[] = dates.map((date) => ({ date, progress: user.days[date] }))
    let cursor = 0
    async function worker() {
      while (cursor < rows.length && !controller.signal.aborted) {
        const row = rows[cursor++]
        if (row.date === day.date) {
          row.lesson = day
          continue
        }
        if (!known.has(row.date)) continue
        try {
          const res = await fetch('./data/days/' + row.date + '.json', {
            signal: controller.signal,
          })
          if (res.ok) {
            const d: Day = await res.json()
            if (d.date === row.date) row.lesson = d
          }
        } catch {
          /* Preserve local notes even if the historical course isn't cached. */
        }
      }
    }
    Promise.all(Array.from({ length: 4 }, worker)).then(() => {
      if (!controller.signal.aborted) setParts(rows)
    })
    return () => controller.abort()
  }, [scope, entries, user, calendar, day, retry])
  const available = parts?.filter((row) => row.lesson || studied(row.progress)) || []
  const missing = parts?.filter((row) => !row.lesson) ?? []
  return (
    <section className="panel practice export-panel">
      <h2>
        <LibraryBig />
        Notebook 知识源
      </h2>
      <p className="muted">合并成一个文件，供 NotebookLM、Gemini 或其他笔记应用使用。</p>
      <div className="seg" role="group" aria-label="导出日期范围">
        {(Object.keys(scopeLabels) as Scope[]).map((s) => (
          <button key={s} aria-pressed={scope === s} onClick={() => setScope(s)}>
            {scopeLabels[s]}
          </button>
        ))}
      </div>
      {!parts ? (
        <p role="status">正在整理课程与笔记…</p>
      ) : (
        <>
          {missing.length > 0 && (
            <div className="missed">
              <p>
                {missing.map((p) => p.date).join('、')}{' '}
                的课程未能读取，仅保留这些日期已有的本机记录。
              </p>
              <button className="link" onClick={() => refresh(retry + 1)}>
                <RefreshCw />
                重新读取
              </button>
            </div>
          )}
          {available.length ? (
            <>
              <div className="row wrap">
                <span className="muted">
                  {available.length} 天 · {available[0].date}
                  {available.length > 1 ? ' 至 ' + available.at(-1)!.date : ''}
                </span>
                <div className="tabs">
                  {(['txt', 'md'] as const).map((f) => (
                    <button key={f} aria-pressed={format === f} onClick={() => setFormat(f)}>
                      .{f}
                    </button>
                  ))}
                </div>
              </div>
              <Actions
                key={scope + format + retry}
                file={{
                  content: notebook(available, format),
                  mime: format === 'txt' ? 'text/plain' : 'text/markdown',
                  name:
                    'Dayling-' +
                    available[0].date +
                    (available.length > 1 ? '_' + available.at(-1)!.date : '') +
                    '.' +
                    format,
                }}
              />
            </>
          ) : (
            <p className="muted">
              {scope === 'today'
                ? calendar + ' 暂无课程，可导出上方所选日期的 Markdown。'
                : '这个范围暂无记录，试试其他日期范围。'}
            </p>
          )}
        </>
      )}
    </section>
  )
}

export default function ExportCenter({
  day,
  user,
  save,
  entries,
}: Personal & { day: Day; entries: IndexEntry[] }) {
  const p = user.days[day.date] ?? blank()
  return (
    <div className="narrow stack exports">
      <a className="link self-start" href={'#day/' + day.date}>
        <ArrowLeft />
        返回 {day.theme}
      </a>
      <div className="row wrap">
        <h1>导出与备份中心</h1>
        <span className="muted flex items-center gap-1">
          <CheckCircle2 size={15} />
          本机生成
        </span>
      </div>
      <section className="panel practice export-panel">
        <h2>
          <FileText />
          Notion 单日笔记
        </h2>
        <label className="lesson-link relative">
          <div>
            <span>
              {day.date} · {day.recommendedLevel}
            </span>
            <h3>{day.theme}</h3>
          </div>
          <select
            aria-label="切换导出日期"
            value={day.date}
            className="absolute inset-0 w-full opacity-0 cursor-pointer"
            onChange={(e) => (location.hash = 'export/' + e.target.value)}
          >
            {[...entries].reverse().map((d) => (
              <option key={d.date} value={d.date}>
                {d.date} · {d.theme}
              </option>
            ))}
          </select>
          <span>
            切换课程 <ChevronDown size={15} />
          </span>
        </label>
        <p className="muted">
          含词汇表、搭配、错听句、口语和写作记录、自检清单、今日加练和个人笔记。也可用 Obsidian
          打开。
        </p>
        <Actions
          key={day.date}
          file={{
            name: day.date + '-' + day.theme + '.md',
            content: markdown(day, p),
            mime: 'text/markdown',
          }}
        />
      </section>
      <Knowledge day={day} entries={entries} user={user} />
      <Backup user={user} save={save} />
    </div>
  )
}
