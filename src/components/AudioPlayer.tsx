import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Pause, Play, Repeat1, RotateCcw } from 'lucide-react'
import { rates } from '../lib/types'
import { audioURL, setSpeed } from '../lib/compat'
import './media.css'

type Props = {
  text: string
  audio?: string | null
  rate: number
  onRate: (rate: number) => void
  onPlay?: () => void
}

const bars = Array.from(
  { length: 45 },
  (_, i) => 6 + Math.round(26 * Math.abs(Math.sin(i * 0.89) * Math.cos(i * 0.23))),
)

export default function AudioPlayer(props: Props) {
  // A new sentence gets its own audio element and playback counters.
  return <SentencePlayer key={JSON.stringify([props.audio, props.text])} {...props} />
}

function SentencePlayer({ audio, text, rate, onRate, onPlay }: Props) {
  const file = useRef<HTMLAudioElement>(null)
  const speech = useRef<SpeechSynthesisUtterance | null>(null)
  const cursor = useRef(0)
  const started = useRef(false)
  const active = useRef(false)
  const loop = useRef(false)
  const latest = useRef({ rate, onPlay })
  const useVoice = useRef(!audio)
  const [voice, setVoice] = useState(!audio)
  const [state, setState] = useState<'idle' | 'loading' | 'playing' | 'paused'>('idle')
  const [looping, setLooping] = useState(false)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    latest.current = { rate, onPlay }
    if (file.current) setSpeed(file.current, rate)
  }, [rate, onPlay])

  function cancelSpeech() {
    if (!speech.current) return
    speech.current = null // Ignore late callbacks from this utterance.
    window.speechSynthesis.cancel()
  }

  function pause() {
    if (!active.current) return
    active.current = false
    file.current?.pause()
    cancelSpeech()
    setState('paused')
  }

  useEffect(() => {
    const el = file.current!
    const yieldAudio = (e: Event) => {
      if ((e as CustomEvent).detail !== el) pause()
    }
    window.addEventListener('media-play', yieldAudio)
    window.addEventListener('pagehide', pause)
    return () => {
      window.removeEventListener('media-play', yieldAudio)
      window.removeEventListener('pagehide', pause)
      active.current = false
      el.pause()
      cancelSpeech()
    }
  }, [])

  function playing() {
    if (!active.current) return
    setState('playing')
    // Resuming, changing speed or recovering from buffering is not a replay.
    if (!started.current) {
      started.current = true
      latest.current.onPlay?.()
    }
  }

  function ended() {
    if (!active.current) return
    active.current = started.current = false
    cursor.current = 0
    setProgress(1)
    setState('idle')
    if (loop.current) play(true)
  }

  function failed() {
    active.current = false
    setState('idle')
    setError('暂时无法朗读。请检查系统英文语音包或更换浏览器后重试。')
  }

  function speak(speed: number) {
    cancelSpeech()
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return failed()
    const start = cursor.current
    const utterance = new SpeechSynthesisUtterance(text.slice(start))
    speech.current = utterance
    utterance.lang = 'en-US'
    utterance.rate = speed
    utterance.voice =
      speechSynthesis.getVoices().find((v) => v.localService && /^en[-_]/i.test(v.lang)) ?? null
    utterance.onstart = () => {
      if (speech.current === utterance) playing()
    }
    // Most system voices report word boundaries. On others resume starts
    // from the beginning of the sentence instead of guessing and skipping words.
    utterance.onboundary = (e) => {
      if (speech.current !== utterance || start + e.charIndex >= text.length) return
      cursor.current = start + e.charIndex
      setProgress(cursor.current / text.length)
    }
    utterance.onend = () => {
      if (speech.current !== utterance) return
      speech.current = null
      ended()
    }
    utterance.onerror = () => {
      if (speech.current !== utterance) return
      speech.current = null
      failed()
    }
    try {
      speechSynthesis.speak(utterance)
    } catch {
      speech.current = null
      failed()
    }
  }

  function fallback() {
    if (!active.current || useVoice.current) return
    useVoice.current = true
    setVoice(true)
    file.current?.pause()
    setProgress(0)
    speak(latest.current.rate)
  }

  function play(restart = false) {
    const el = file.current!
    window.dispatchEvent(new CustomEvent('media-play', { detail: el }))
    setError('')
    if (restart || el.ended || progress === 1) {
      started.current = false
      cursor.current = 0
      setProgress(0)
      if (!useVoice.current && el.readyState) el.currentTime = 0
    }
    active.current = true
    setState('loading')
    if (useVoice.current) return speak(latest.current.rate)
    setSpeed(el, latest.current.rate)
    if (!el.paused && el.readyState >= 3) return playing()
    // No fetch/crossOrigin here. Public sentence hosts may omit CORS headers.
    el.play().catch((e: DOMException) => {
      if (e.name !== 'AbortError') fallback()
    })
  }

  // Some engines neither reject nor start when offline voices are absent.
  useEffect(() => {
    if (state !== 'loading') return
    const timer = window.setTimeout(() => {
      if (!active.current) return
      if (!useVoice.current) return fallback()
      cancelSpeech()
      failed()
    }, 12000)
    return () => window.clearTimeout(timer)
  }, [state, voice])

  const busy = state === 'loading' || state === 'playing'
  const playLabel = busy ? '暂停' : state === 'paused' ? '继续播放' : '播放'
  return (
    <div className="media-player">
      <audio
        ref={file}
        src={audioURL(audio, document.baseURI)}
        preload="none"
        onPlaying={() => {
          if (!useVoice.current) playing()
        }}
        onEnded={() => {
          if (!useVoice.current) ended()
        }}
        onError={fallback}
        onPause={(e) => {
          if (!useVoice.current && !e.currentTarget.ended && e.currentTarget.paused) pause()
        }}
        onLoadedMetadata={(e) => {
          setSpeed(e.currentTarget, latest.current.rate)
          if (Number.isFinite(e.currentTarget.duration)) setDuration(e.currentTarget.duration)
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget
          if (!useVoice.current && el.duration > 0) setProgress(el.currentTime / el.duration)
        }}
      />
      <div className="media-controls">
        <button
          type="button"
          className="media-play"
          aria-label={playLabel}
          onClick={() => (busy ? pause() : play())}
        >
          {state === 'loading' ? (
            <LoaderCircle className="media-spin" size={21} />
          ) : busy ? (
            <Pause size={20} fill="currentColor" />
          ) : (
            <Play size={21} fill="currentColor" />
          )}
        </button>
        <div
          className="media-wave"
          role={voice ? 'progressbar' : undefined}
          aria-label={voice ? '朗读进度' : undefined}
          aria-valuenow={voice ? Math.round(progress * 100) : undefined}
        >
          {bars.map((height, i) => (
            <i
              key={i}
              aria-hidden
              style={{
                height,
                backgroundColor: i < progress * bars.length ? '#17634e' : '#a8cab9',
              }}
            />
          ))}
          {!voice && duration > 0 && (
            <input
              type="range"
              min={0}
              max={duration}
              step="any"
              value={progress * duration}
              aria-label="调节播放位置"
              onChange={(e) => {
                file.current!.currentTime = e.currentTarget.valueAsNumber
                setProgress(e.currentTarget.valueAsNumber / duration)
              }}
            />
          )}
        </div>
        <button
          type="button"
          className="media-icon"
          title="重播"
          aria-label="重播"
          onClick={() => play(true)}
        >
          <RotateCcw size={20} />
        </button>
        <button
          type="button"
          className="media-icon"
          title="单句循环"
          aria-label="单句循环"
          aria-pressed={looping}
          onClick={() => setLooping((loop.current = !loop.current))}
        >
          <Repeat1 size={21} />
        </button>
      </div>
      <div className="media-rates" role="group" aria-label="播放速度">
        {rates.map((r) => (
          <button
            key={r}
            type="button"
            aria-pressed={rate === r}
            onClick={() => {
              if (rate === r) return
              onRate(r)
              if (speech.current) speak(r)
            }}
          >
            {r === 1 ? '1.0' : r}×
          </button>
        ))}
      </div>
      {error ? (
        <p className="media-error" role="alert">
          {error}
        </p>
      ) : (
        voice && <p className="media-hint">{audio ? '音频不可用，已切换至系统朗读' : '系统朗读'}</p>
      )}
    </div>
  )
}
