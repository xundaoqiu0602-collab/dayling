import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runInNewContext } from 'node:vm'
import { audioURL, createRecorder, recordingExtension, setSpeed } from '../src/lib/compat.ts'
import { buildOffline } from '../scripts/offline.mjs'

const scope = 'https://student.github.io/dayling/'
const file = 'data/days/2026-12-26/audio/L1.mp3'

test('Pages 子路径下安装范围、图标尺寸与音频解析一致', () => {
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
  for (const field of ['scope', 'start_url', 'id']) {
    assert.equal(new URL(manifest[field], scope + 'manifest.webmanifest').href, scope)
  }
  assert.equal(manifest.display, 'standalone')
  for (const purpose of ['any', 'maskable']) {
    for (const size of [192, 512]) {
      const icon = manifest.icons.find(
        (i) => i.purpose === purpose && i.sizes === size + 'x' + size,
      )
      const bytes = readFileSync(join('public', icon.src))
      assert.equal(bytes.toString('ascii', 1, 4), 'PNG')
      assert.equal(bytes.readUInt32BE(16), size)
      assert.equal(bytes.readUInt32BE(20), size)
    }
  }
  for (const prefix of ['/', './', '']) {
    assert.equal(audioURL(prefix + file, scope + 'index.html#listening'), scope + file)
  }
  const external = 'https://audio.tatoeba.org/sentences/eng/1.mp3'
  assert.equal(audioURL(external, scope), external)
  assert.equal(audioURL(null, scope), undefined)
})

test('录音编码按可用性选择，构造失败回退，按实际容器取后缀', () => {
  const opus = 'audio/webm;codecs=opus'
  class Recorder {
    static allowed = new Set([opus, 'audio/webm', 'audio/mp4'])
    static isTypeSupported(mime) {
      return this.allowed.has(mime)
    }
    constructor(stream, options) {
      if (stream.bad === options?.mimeType && options) throw Error('unsupported')
      this.format = options?.mimeType
    }
  }
  assert.equal(createRecorder({}, Recorder).format, opus)
  assert.equal(createRecorder({ bad: opus }, Recorder).format, 'audio/webm')
  Recorder.allowed = new Set(['audio/mp4'])
  assert.equal(createRecorder({}, Recorder).format, 'audio/mp4')
  Recorder.allowed.clear()
  assert.equal(createRecorder({}, Recorder).format, undefined)
  assert.equal(recordingExtension(opus), 'webm')
  assert.equal(recordingExtension('audio/MP4; codecs=mp4a.40.2'), 'm4a')
  assert.equal(recordingExtension('audio/ogg'), 'ogg')
})

test('各档播放及慢速回放保持音高，兼容 WebKit', () => {
  for (const prop of ['preservesPitch', 'webkitPreservesPitch']) {
    for (const speed of [0.75, 0.85, 1, 1.15]) {
      const player = { [prop]: false }
      setSpeed(player, speed)
      assert.equal(player[prop], true)
      assert.equal(player.playbackRate, speed)
    }
  }
})

// Synthetic files let us exercise the actual build step without touching dist.
function archiveFixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'dayling-sw-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const input = join(root, 'course')
  const dist = join(root, 'output')
  mkdirSync(dist)
  mkdirSync(join(input, 'licenses'), { recursive: true })
  writeFileSync(join(input, 'licenses', 'KyleBing.txt'), 'license')
  writeFileSync(join(dist, 'index.html'), 'home')
  const dates = Array.from({ length: 36 }, (_, i) =>
    new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
  )
  for (const date of dates) {
    const folder = join(input, 'days', date, 'audio')
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'L1.mp3'), 'abcdef')
    writeFileSync(join(input, 'days', date + '.json'), JSON.stringify({ date }))
  }
  writeFileSync(join(input, 'manifest.json'), JSON.stringify(dates.map((date) => ({ date }))))
  const config = buildOffline(input, dist)
  return { dates, input, dist, config }
}

test('构建仅预缓存最近 5 天，单日内容更新不会使其他历史音频失效', (t) => {
  const { dates, input, dist, config } = archiveFixture(t)
  const hasDate = (date) => config.assets.includes('data/days/' + date + '.json')
  assert.deepEqual(dates.filter(hasDate), dates.slice(-5))
  assert.equal(config.assets.filter((p) => p.endsWith('.mp3')).length, 5)
  assert.ok(config.assets.includes('data/manifest.json'))
  assert.ok(config.assets.includes('index.html'))
  assert.equal(readFileSync(join(dist, 'data', 'licenses', 'KyleBing.txt'), 'utf8'), 'license')
  assert.ok(!config.assets.includes('data/licenses/KyleBing.txt'))
  assert.equal(Object.keys(config.history).length, 31)
  const path = join('days', dates[0], 'audio', 'L1.mp3')
  assert.equal(readFileSync(join(dist, 'data', path), 'utf8'), 'abcdef')
  writeFileSync(join(input, path), 'modified')
  const updated = buildOffline(input, dist)
  assert.notEqual(config.version, updated.version)
  assert.notEqual(config.history[dates[0]], updated.history[dates[0]])
  assert.equal(config.history[dates[1]], updated.history[dates[1]])
})

test('子目录 SW 跨域放行、缓存隔离、历史按需限量、离线音频分段', async (t) => {
  const { dates, dist } = archiveFixture(t)
  const events = {}
  const stores = new Map()
  const calls = []
  function fetch(url) {
    calls.push(url)
    return new Response(readFileSync(join(dist, new URL(url).pathname.slice('/dayling/'.length))))
  }
  const caches = {
    keys: () => [...stores.keys()],
    delete: (key) => stores.delete(key),
    open: async (name) => {
      if (!stores.has(name)) stores.set(name, new Map())
      const store = stores.get(name)
      return {
        addAll: (reqs) => reqs.forEach((req) => store.set(req.url, fetch(req.url))),
        put: (key, response) => store.set(key, response),
        match: (key) => store.get(key)?.clone(),
        keys: () => [...store.keys()],
        delete: (key) => store.delete(key),
      }
    },
  }
  runInNewContext(readFileSync(join(dist, 'sw.js'), 'utf8'), {
    self: {
      registration: { scope },
      clients: { claim() {} },
      addEventListener: (name, cb) => (events[name] = cb),
    },
    caches,
    fetch,
    Response,
    Request,
    URL,
  })
  const lifecycle = (name) => new Promise((resolve) => events[name]({ waitUntil: resolve }))
  const request = (path, range) => {
    const request = new Request(new URL(path, scope), { headers: range ? { Range: range } : {} })
    let result
    events.fetch({ request, respondWith: (p) => (result = p) })
    return result
  }
  const prefix = 'dayling:' + encodeURIComponent(scope) + ':'
  await caches.open(prefix + 'old')
  await caches.open('dayling:unrelated')
  await lifecycle('install')
  await lifecycle('activate')
  assert.ok(!stores.has(prefix + 'old'))
  assert.ok(stores.has('dayling:unrelated'))
  assert.equal(request('https://audio.tatoeba.org/sentences/eng/1.mp3'), undefined)
  assert.equal(request('../other/index.html'), undefined)
  assert.equal(await (await request('?source=app')).text(), 'home')
  const audioPath = (date) => 'data/days/' + date + '/audio/L1.mp3'
  assert.ok(!calls.includes(scope + audioPath(dates[0])))
  const initial = calls.length
  const recent = await request(audioPath(dates.at(-1)), 'bytes=0-1')
  assert.equal(recent.status, 206)
  assert.equal(await recent.text(), 'ab')
  assert.equal(calls.length, initial)

  const old = audioPath(dates[0])
  const first = await request(old, 'bytes=1-2')
  assert.equal(first.headers.get('Content-Range'), 'bytes 1-2/6')
  assert.equal(await first.text(), 'bc')
  assert.equal(await (await request(old, 'bytes=-2')).text(), 'ef')
  assert.equal(await (await request(old, 'bytes=3-')).text(), 'def')
  assert.equal((await request(old, 'bytes=10-20')).status, 416)
  assert.equal(await (await request(old)).text(), 'abcdef')
  assert.equal(calls.length, initial + 1, '后续分段读取命中已缓存的完整音频')
  for (const date of dates.slice(0, -5)) {
    await request(audioPath(date))
    await request('data/days/' + date + '.json')
  }
  assert.equal(stores.get(prefix + 'history-json').size, 30)
  assert.equal(stores.get(prefix + 'history-audio').size, 20)
  await request(old)
  assert.equal(calls.at(-1), scope + old)
})
