/** Saves text made in the browser as a file. */
export function downloadText(filename: string, text: string, type: string) {
  downloadBlob(filename, new Blob([text], { type }))
}

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** A part of a file name: without characters that Windows, macOS or a shell trip over. */
export function fileNamePart(text: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = text.normalize('NFC').replace(/[\u0000-\u001F\u007F\\/:*?"<>|\s]+/g, '-')
  // By character, so no emoji is cut in half; short enough in Japanese too.
  return [...clean].slice(0, 40).join('').replace(/^[-.]+|[-.]+$/g, '')
}
