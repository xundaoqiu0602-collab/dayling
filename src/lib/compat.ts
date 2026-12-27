// The installed app may live under /user/repo/, not at the origin root.
export function audioURL(path: string | null | undefined, base: string): string | undefined {
  if (!path) return undefined
  if (path.startsWith('https://')) return path
  return new URL(path.replace(/^\/+/, ''), base).href
}

export function setSpeed(
  audio: HTMLMediaElement & { webkitPreservesPitch?: boolean },
  rate: number,
) {
  if ('preservesPitch' in audio) audio.preservesPitch = true
  if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true
  audio.playbackRate = rate
}

export function createRecorder(stream: MediaStream, Recorder = MediaRecorder): MediaRecorder {
  // Android WebViews can report support but fail when configuring the device.
  for (const mimeType of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
    try {
      if (Recorder.isTypeSupported?.(mimeType)) return new Recorder(stream, { mimeType })
    } catch {
      // Try the next known container, then the browser's own default.
    }
  }
  return new Recorder(stream)
}

export function recordingExtension(mimeType: string) {
  const format = mimeType.toLowerCase().split(';')[0].trim().split('/').pop()
  if (format === 'mp4' || format === 'x-m4a') return 'm4a'
  if (format === 'mpeg') return 'mp3'
  if (format === 'x-wav') return 'wav'
  return format && /^[a-z0-9]+$/.test(format) ? format : 'webm'
}
