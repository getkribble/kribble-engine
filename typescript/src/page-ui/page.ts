export async function handleCopyClick(event: Event) {
  const button = (event.target as Element).closest('.code > .copy')
  if (!button) return

  const code = button.parentElement!.querySelector('pre')!
  await copyText(code.textContent)
  button.classList.add('is-copied')
  setTimeout(() => button.classList.remove('is-copied'), 1500)
}

export async function copyText(text: string) {
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text)
    return
  }

  // Without HTTPS there is no clipboard API, only copying a selection.
  const textarea = document.createElement('textarea')
  textarea.value = text
  document.body.append(textarea)
  textarea.select()
  const isCopied = document.execCommand('copy')
  textarea.remove()
  if (!isCopied) throw new Error('The browser denied access to the clipboard.')
}
