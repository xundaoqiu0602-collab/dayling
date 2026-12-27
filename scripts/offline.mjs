import { createHash } from 'node:crypto'
import { cpSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const worker = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
const localPath = (dir, path) => relative(dir, path).split(sep).join('/')

// Scheduling uses Asia/Shanghai. Future samples must not evict today's lesson.
export function cacheDates(entries, now = new Date()) {
  const tomorrow = new Date(now.getTime() + 32 * 3600000).toISOString().slice(0, 10)
  const end = Math.min(
    entries.length,
    Math.max(5, entries.filter((e) => e.date <= tomorrow).length),
  )
  return new Set(entries.slice(Math.max(0, end - 5), end).map((e) => e.date))
}

// Keep every dated lesson available at its own static URL, but prefetch just
// five. One revision per archived date lets a cached MP3 survive daily deploys
// while invalidating an edited lesson without embedding a full audio inventory.
export function buildOffline(input, dist) {
  cpSync(input, join(dist, 'data'), {
    recursive: true,
    filter: (path) => {
      const name = localPath(input, path)
      return (
        !name ||
        name === 'manifest.json' ||
        /^licenses(?:\/[\w.-]+\.txt)?$/.test(name) ||
        /^days(?:\/\d{4}-\d\d-\d\d(?:\.json|\/audio(?:\/[\w.-]+\.(?:mp3|srt))?)?)?$/.test(name)
      )
    },
  })
  const entries = JSON.parse(readFileSync(join(input, 'manifest.json'), 'utf8'))
  const recent = cacheDates(entries)
  const files = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => localPath(dist, join(entry.parentPath, entry.name)))
    .filter((path) => path !== 'sw.js')
    .sort()

  if (!files.includes('index.html')) throw new Error('请先运行 Vite 构建')
  const hash = createHash('sha256').update(worker)
  const assets = []
  const dates = new Map()
  for (const path of files) {
    const url = path.split('/').map(encodeURIComponent).join('/')
    const date = /^data\/days\/(\d{4}-\d\d-\d\d)[./]/.exec(url)?.[1]
    const bytes = readFileSync(join(dist, path))
    const digest = createHash('sha256').update(url).update(bytes).digest()
    hash.update(digest)
    if (!date || recent.has(date)) {
      if (!url.endsWith('.srt') && !url.startsWith('data/licenses/')) assets.push(url)
    } else {
      if (!dates.has(date)) dates.set(date, createHash('sha256'))
      dates.get(date).update(digest)
    }
  }
  const history = Object.fromEntries(
    [...dates].map(([date, h]) => [date, h.digest('hex').slice(0, 12)]),
  )
  const version = hash.update(JSON.stringify(assets)).digest('hex').slice(0, 20)
  const config = { version, assets, history }
  writeFileSync(join(dist, 'sw.js'), 'const BUILD = ' + JSON.stringify(config) + '\n' + worker)
  return config
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { assets, history } = buildOffline(join(root, 'data'), join(root, 'dist'))
  console.log(
    '预缓存 ' + assets.length + ' 个文件，' + Object.keys(history).length + ' 份历史课程按需读取',
  )
}
