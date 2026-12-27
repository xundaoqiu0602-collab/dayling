import type { Drill } from './training.ts'
import { levels } from './types.ts'
import { words } from './adaptiveListening.ts'

type PublicText = {
  lang: string
  id: number
  owner: string
  text: string
  is_unapproved: boolean
  license: string
  is_direct?: boolean
  script?: string
}
type Recording = { author: string; license?: string; licence?: string; attribution_url: string }
type PublicSentence = PublicText & { translations?: PublicText[]; audios?: Recording[] }
const textLicenses = new Set(['CC BY 2.0 FR', 'CC0 1.0'])
const audioLicenses = new Set([...textLicenses, 'CC BY 3.0', 'CC BY 4.0'])
const licenseUrl: Record<string, string> = {
  'CC BY 2.0 FR': 'https://creativecommons.org/licenses/by/2.0/fr/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
}
function acceptable(s: PublicText, lang: string) {
  return (
    s?.lang === lang &&
    s.is_unapproved === false &&
    textLicenses.has(s.license) &&
    Number.isSafeInteger(s.id) &&
    s.id > 0 &&
    typeof s.owner === 'string' &&
    s.owner.trim() &&
    typeof s.text === 'string' &&
    s.text.length > 0 &&
    s.text.length < 360 &&
    !/[<>\r\n]/.test(s.text)
  )
}
const attribution = (s: PublicText) =>
  s.owner +
  ' · ' +
  s.license +
  ' ' +
  licenseUrl[s.license] +
  ' · https://tatoeba.org/en/sentences/show/' +
  s.id

// A sentence URL can point to more than one contributor's recording. Only use it
// when there is exactly one explicitly licensed recording with clear attribution.
export function licensedRows(data: unknown, date: string): Drill[] {
  if (!Array.isArray(data)) return []
  const found = new Set<string>(),
    rows: Drill[] = []
  for (const s of data as PublicSentence[]) {
    if (!acceptable(s, 'eng') || !Array.isArray(s.translations) || !Array.isArray(s.audios))
      continue
    const zh = s.translations.find(
      (t) => acceptable(t, 'cmn') && t.is_direct && t.script !== 'Hant',
    )
    const n = words(s.text).length
    if (!zh || n < 5 || n > 32 || found.has(s.text) || s.audios.length > 1) continue
    let audio = null
    const sources = [attribution(s), attribution(zh)]
    if (s.audios.length) {
      const r = s.audios[0],
        license = r?.license ?? r?.licence
      if (
        !license ||
        !audioLicenses.has(license) ||
        typeof r.author !== 'string' ||
        !r.author.trim() ||
        !/^https:\/\/[\w./%-]+$/.test(r.attribution_url)
      )
        continue
      audio = 'https://audio.tatoeba.org/sentences/eng/' + s.id + '.mp3'
      sources.push(
        r.author + ' · ' + license + ' ' + licenseUrl[license] + ' · ' + r.attribution_url,
      )
    }
    found.add(s.text)
    rows.push({
      item: {
        date,
        kind: '错句',
        front: s.text,
        back: zh.text,
        example: 'Tatoeba #' + s.id,
        audio,
      },
      level: levels[[8, 13, 19, 25].filter((k) => n > k).length],
      credit: 'Tatoeba · ' + sources.join(' / '),
    })
  }
  return rows.sort((a, b) => Number(!!b.item.audio) - Number(!!a.item.audio))
}

export async function onlinePractice(date: string, query: string, signal: AbortSignal) {
  const params = new URLSearchParams({
    lang: 'eng',
    include: 'audios',
    'trans:lang': 'cmn',
    'trans:is_direct': 'yes',
    is_unapproved: 'no',
    is_orphan: 'no',
    sort: 'random',
    limit: '40',
    q: query,
    word_count: '5-32',
  })
  const response = await fetch('https://api.tatoeba.org/v1/sentences?' + params, {
    signal,
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
  })
  if (!response.ok) throw Error()
  return licensedRows((await response.json()).data, date).slice(0, 5)
}
