import { useEffect, useRef, useState } from 'react'
import { Download, Mic, Square } from 'lucide-react'
import { createRecorder, recordingExtension, setSpeed } from '../lib/compat'
import './media.css'

type Props = { onRecorded?: () => void }

function release(stream: MediaStream) {
  stream.getTracks().forEach((track) => track.stop())
}

function formatTime(seconds: number) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60)
}

export default function Recorder({ onRecorded }: Props) {
  const recorder = useRef<MediaRecorder | null>(null)
  const player = useRef<HTMLAudioElement>(null)
  const request = useRef(0)
  const latest = useRef(onRecorded)
  const [mode, setMode] = useState<'ready' | 'asking' | 'recording' | 'saving'>('ready')
  const [clip, setClip] = useState<{ url: string; filename: string } | null>(null)
  const [error, setError] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [slow, setSlow] = useState(false)
  const recording = mode === 'recording'

  useEffect(() => {
    latest.current = onRecorded
  }, [onRecorded])
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url)
    },
    [clip],
  )
  useEffect(() => {
    if (!recording) return
    const start = Date.now()
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 250)
    return () => window.clearInterval(timer)
  }, [recording])

  function stop() {
    const rec = recorder.current
    if (!rec) return
    setMode('saving')
    if (rec.state !== 'inactive') rec.stop()
    release(rec.stream)
  }

  useEffect(() => {
    const yieldAudio = (e: Event) => {
      if ((e as CustomEvent).detail !== player.current) player.current?.pause()
    }
    const leave = () => {
      player.current?.pause()
      if (recorder.current) stop()
      else {
        request.current++
        setMode('ready')
      }
    }
    const background = () => {
      if (document.hidden && recorder.current) stop()
    }
    window.addEventListener('media-play', yieldAudio)
    window.addEventListener('pagehide', leave)
    document.addEventListener('visibilitychange', background)
    return () => {
      window.removeEventListener('media-play', yieldAudio)
      window.removeEventListener('pagehide', leave)
      document.removeEventListener('visibilitychange', background)
      request.current++
      const rec = recorder.current
      if (rec && rec.state !== 'inactive') rec.stop()
      if (rec) release(rec.stream)
    }
  }, [])

  async function start() {
    setError('')
    if (!window.isSecureContext)
      return setError(
        '录音需要 HTTPS。请在 Chrome 或 Edge 打开 GitHub Pages 的 https:// 链接。手机访问电脑的 HTTP 局域网地址无法录音。',
      )
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      return setError('当前浏览器不支持录音，请在新版 Chrome 或 Edge 中打开网页。')
    }
    player.current?.pause()
    const id = ++request.current
    setMode('asking')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      // The permission prompt may outlive this page, or be cancelled in the UI.
      if (id !== request.current) return release(stream)
      if (document.hidden) {
        setMode('ready')
        return release(stream)
      }
      window.dispatchEvent(new CustomEvent('media-play', { detail: player.current }))
      const rec = createRecorder(stream)
      recorder.current = rec
      const parts: Blob[] = []
      let interrupted = false
      rec.ondataavailable = (event) => {
        if (event.data.size > 0) parts.push(event.data)
      }
      rec.onerror = () => {
        interrupted = true
      }
      rec.onstop = () => {
        release(rec.stream)
        if (id !== request.current) return
        recorder.current = null
        setMode('ready')
        if (interrupted || !parts.length) return setError('未能保存录音，请检查麦克风后重试。')
        const type = parts[0].type || rec.mimeType
        const extension = recordingExtension(type)
        const url = URL.createObjectURL(new Blob(parts, { type }))
        setSlow(false)
        setClip({ url, filename: 'shadowing-' + Date.now() + '.' + extension })
        latest.current?.()
      }
      rec.start()
      setSeconds(0)
      setMode('recording')
    } catch (e) {
      if (stream) release(stream)
      if (id !== request.current) return
      recorder.current = null
      setMode('ready')
      const name = e instanceof DOMException ? e.name : ''
      setError(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? '麦克风访问被拒绝。请点地址栏左侧的网站设置 → 权限 → 麦克风 → 允许。若仍无法录音，请在安卓设置 → 应用 → 浏览器 → 权限中允许麦克风，然后重新打开。'
          : name === 'NotFoundError'
            ? '未检测到麦克风，请连接后重试。'
            : '暂时无法录音，请检查麦克风是否被占用。',
      )
    }
  }

  function toggle() {
    if (recording) return stop()
    if (mode === 'asking') {
      request.current++
      setMode('ready')
      return
    }
    void start()
  }

  return (
    <div className="media-recorder">
      <button
        type="button"
        className="media-record"
        data-active={recording}
        disabled={mode === 'saving'}
        onClick={toggle}
      >
        {recording ? <Square size={16} fill="currentColor" /> : <Mic size={19} />}
        {recording
          ? '停止录音 ' + formatTime(seconds)
          : mode === 'asking'
            ? '取消麦克风请求'
            : mode === 'saving'
              ? '保存中…'
              : clip
                ? '重新录音'
                : '开始录音'}
      </button>
      {error && (
        <p role="alert" className="media-error">
          {error}
        </p>
      )}
      {clip && mode === 'ready' && (
        <>
          <audio
            ref={player}
            controls
            src={clip.url}
            aria-label="我的录音"
            onLoadedMetadata={(e) => {
              setSpeed(e.currentTarget, slow ? 0.75 : 1)
            }}
            onPlay={(e) => {
              window.dispatchEvent(new CustomEvent('media-play', { detail: e.currentTarget }))
              setSpeed(e.currentTarget, slow ? 0.75 : 1)
            }}
            onError={() => setError('浏览器无法回放，请下载后用本机播放器打开。')}
          />
          <div className="media-record-actions">
            <button
              type="button"
              aria-pressed={slow}
              onClick={() => {
                if (player.current) setSpeed(player.current, slow ? 1 : 0.75)
                setSlow(!slow)
              }}
            >
              0.75× 慢放
            </button>
            <a href={clip.url} download={clip.filename}>
              <Download size={16} />
              下载录音
            </a>
          </div>
        </>
      )}
      <p className="media-hint">录音仅在本机临时保留，重录或离开前请下载。</p>
    </div>
  )
}
