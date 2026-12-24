import { Streamdown } from 'streamdown/core'
import type { MouseEvent } from 'react'

export interface AssistantMessageProps {
  text: string
  isAnimating?: boolean
  className?: string
}

function buildWordFriendlyTableHtml(table: HTMLTableElement): string {
  const clone = table.cloneNode(true) as HTMLTableElement
  clone.removeAttribute('data-streamdown')
  clone.setAttribute(
    'style',
    'border-collapse:collapse;width:100%;font-family:Calibri,Arial,sans-serif;font-size:11pt;',
  )
  clone.querySelectorAll('th').forEach((cell) => {
    cell.setAttribute(
      'style',
      'border:1px solid #999;padding:6px 8px;text-align:left;vertical-align:top;background-color:#f2f2f2;font-weight:600;',
    )
  })
  clone.querySelectorAll('td').forEach((cell) => {
    cell.setAttribute(
      'style',
      'border:1px solid #999;padding:6px 8px;text-align:left;vertical-align:top;',
    )
  })
  return clone.outerHTML
}

function tableToCsv(table: HTMLTableElement): string {
  const rows = Array.from(table.querySelectorAll('tr'))
  return rows
    .map((row) =>
      Array.from(row.querySelectorAll('th, td'))
        .map((cell) => {
          const value = (cell.textContent ?? '').replace(/\s+/g, ' ').trim()
          return /[",\r\n]/.test(value)
            ? `"${value.replace(/"/g, '""')}"`
            : value
        })
        .join(','),
    )
    .join('\r\n')
}

function downloadTableAsCsv(table: HTMLTableElement): void {
  const blob = new Blob(['\uFEFF' + tableToCsv(table)], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'truwrk-table.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function copyHtmlWithSelection(html: string): boolean {
  const container = document.createElement('div')
  container.contentEditable = 'true'
  container.style.position = 'fixed'
  container.style.left = '0'
  container.style.top = '0'
  container.style.width = '1px'
  container.style.height = '1px'
  container.style.overflow = 'hidden'
  container.style.opacity = '0'
  container.style.pointerEvents = 'none'
  container.innerHTML = html
  document.body.appendChild(container)
  const selection = window.getSelection()
  const range = document.createRange()
  range.selectNodeContents(container)
  selection?.removeAllRanges()
  selection?.addRange(range)
  let copied = false
  try {
    copied = document.execCommand('copy')
  } catch {
    copied = false
  }
  selection?.removeAllRanges()
  container.remove()
  return copied
}

async function copyTableAsHtml(
  table: HTMLTableElement,
): Promise<boolean> {
  const html = buildWordFriendlyTableHtml(table)
  const plain = table.innerText

  // Copy rich HTML synchronously while the user gesture is active.
  if (copyHtmlWithSelection(html)) return true

  try {
    if (
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function' &&
      typeof ClipboardItem !== 'undefined'
    ) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ])
      return true
    }
  } catch {
    // Clipboard API is unavailable (for example on a non-HTTPS origin).
  }

  return false
}

export function AssistantMessage({
  text,
  isAnimating = false,
  className,
}: AssistantMessageProps) {
  async function handleClickCapture(event: MouseEvent<HTMLDivElement>) {
    const target = event.target as Element | null
    const button = target?.closest('button')
    if (!button) return

    const isCopy = button.title.startsWith('Copy table')
    const isDownload = button.title.startsWith('Download table')
    if (!isCopy && !isDownload) return

    const wrapper = button.closest('[data-streamdown="table-wrapper"]')
    const table = wrapper?.querySelector<HTMLTableElement>('table')
    if (!table) return

    event.preventDefault()
    event.stopPropagation()

    let done = false
    if (isCopy) {
      done = await copyTableAsHtml(table)
    } else {
      downloadTableAsCsv(table)
      done = true
    }
    if (!done) return

    const originalTitle = button.title
    button.title = isCopy ? 'Copied!' : 'Downloaded!'
    button.style.color = 'var(--agent-positive-color)'
    window.setTimeout(() => {
      button.title = originalTitle
      button.style.color = ''
    }, 1600)
  }

  return (
    <div
      className={['agent-assistant-message', className]
        .filter(Boolean)
        .join(' ')}
      onClickCapture={handleClickCapture}
    >
      <Streamdown
        mode={isAnimating ? 'streaming' : 'static'}
        isAnimating={isAnimating}
        className="agent-assistant-message__content"
        controls={{
          table: { copy: true, download: true, fullscreen: false },
          code: { copy: true, download: false },
          mermaid: { copy: true, download: false, fullscreen: false },
          image: { download: false },
        }}
      >
        {text}
      </Streamdown>
    </div>
  )
}
