// CacheStorage is shared by GitHub Pages projects on the same origin.
const scope = self.registration.scope
const prefix = 'dayling:' + encodeURIComponent(scope) + ':'
const shell = prefix + BUILD.version
const lessons = prefix + 'history-json'
const audio = prefix + 'history-audio'
const urls = new Set(BUILD.assets.map((path) => new URL(path, scope).href))

self.addEventListener('message', (event) => {
  if (event.data === 'dayling-update') event.waitUntil(self.skipWaiting())
})

self.addEventListener('install', (event) => {
  // Atomically install the new shell and latest five dates; keep the last
  // working version on failures or while a study session is still open.
  const requests = Array.from(urls, (url) => new Request(url, { cache: 'reload' }))
  event.waitUntil(caches.open(shell).then((cache) => cache.addAll(requests)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      const old = names.filter(
        (name) => name.startsWith(prefix) && ![shell, lessons, audio].includes(name),
      )
      await Promise.all(old.map((name) => caches.delete(name)))
      await self.clients.claim()
    })(),
  )
})

// Android often starts with bytes=0- or a metadata probe. Never put a 206
// into CacheStorage. Slice the cached full sentence for each client instead.
async function audioRange(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim())
  if (!match || (!match[1] && !match[2])) return response
  const blob = await response.blob()
  const size = blob.size
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } })
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': blob.type || 'audio/mpeg',
      'Content-Range': 'bytes ' + start + '-' + end + '/' + size,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  })
}

async function archive(url, revision, isAudio) {
  const cache = await caches.open(isAudio ? audio : lessons)
  const key = url + '?rev=' + revision
  const hit = await cache.match(key)
  if (hit) return hit
  const response = await fetch(url, { cache: 'no-cache' })
  if (response.status !== 200 || response.redirected) return response
  try {
    const maxBytes = isAudio ? 2 * 1024 * 1024 : 256 * 1024
    const size =
      Number(response.headers.get('Content-Length')) || (await response.clone().blob()).size
    if (size <= maxBytes) {
      // The oldest inserted entries roll out first, even across app updates.
      const limit = isAudio ? 20 : 30
      await cache.put(key, response.clone())
      const keys = await cache.keys()
      await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((k) => cache.delete(k)))
    }
  } catch {
    // A storage quota failure must not prevent online playback.
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  // Leave all external audio, including Tatoeba, to the native audio element.
  if (!url.href.startsWith(scope)) return
  url.search = ''
  url.hash = ''
  const key = url.href === scope ? new URL('index.html', scope).href : url.href
  const dated = /^data\/days\/(\d{4}-\d\d-\d\d)(?:\.json|\/audio\/[\w.-]+\.mp3)$/.exec(
    key.slice(scope.length),
  )
  const revision = dated && BUILD.history[dated[1]]
  if (!revision && !urls.has(key)) return

  event.respondWith(
    (async () => {
      const isAudio = key.endsWith('.mp3')
      const response = revision
        ? await archive(key, revision, isAudio)
        : await (await caches.open(shell)).match(key)
      if (!response) return fetch(request)
      const range = request.headers.get('Range')
      return range && isAudio && response.status === 200 ? audioRange(response, range) : response
    })(),
  )
})
