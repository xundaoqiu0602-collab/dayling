export type OutputFile = { name: string; content: string; mime: string }
type Action = 'copy' | 'share' | 'download'
export type Feedback = { message: string; manual?: boolean }

type ShareEnvironment = Pick<Navigator, 'canShare' | 'share' | 'clipboard'>

// Invoke share synchronously within the tap handler. Android may consume transient
// user activation while waiting on a fetch, so callers prepare the file in advance.
export async function deliver(
  file: OutputFile,
  action: Action,
  save: (file: OutputFile) => void,
  api: Partial<ShareEnvironment> = navigator,
): Promise<Feedback> {
  if (action === 'share' && api.share && api.canShare && typeof File !== 'undefined') {
    try {
      const files = [new File([file.content], file.name, { type: file.mime })]
      if (api.canShare({ files })) {
        await api.share({ files })
        return { message: '已交给系统分享，请在目标应用中确认。' }
      }
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError')
        return { message: '已取消分享，未下载文件。' }
    }
  }
  if (action !== 'copy') {
    try {
      save(file)
      return {
        message:
          (action === 'share' ? '当前无法分享此文件，已改为下载。' : '已请求下载。') +
          '请在下载记录中查看 ' +
          file.name,
      }
    } catch {
      /* Some embedded browsers only provide the clipboard. */
    }
  }
  try {
    if (!api.clipboard?.writeText) throw Error()
    await api.clipboard.writeText(file.content)
    return {
      message: action === 'copy' ? '已复制全文，可以粘贴到笔记中。' : '无法下载，已复制全文。',
    }
  } catch {
    return { message: '浏览器未允许复制，请长按下方文字全选并复制。', manual: true }
  }
}
