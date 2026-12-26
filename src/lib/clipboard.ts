/** Copy text to the clipboard; resolves false when the browser blocks it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Clipboard permission can be denied; callers show a manual fallback.
  }
  return false
}
