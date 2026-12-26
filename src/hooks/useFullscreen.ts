import { useCallback, useEffect, useState } from 'react'
import type { RefObject } from 'react'

export interface FullscreenControls {
  isFullscreen: boolean
  supported: boolean
  toggle: () => void
}

/** Fullscreen state for the whole document, toggled on `targetRef`'s element. */
export function useFullscreen(targetRef: RefObject<HTMLElement | null>): FullscreenControls {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [supported] = useState(
    () => typeof document !== 'undefined' && typeof document.documentElement.requestFullscreen === 'function',
  )

  useEffect(() => {
    const handleChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', handleChange)
    return () => document.removeEventListener('fullscreenchange', handleChange)
  }, [])

  const toggle = useCallback(() => {
    if (typeof document === 'undefined') return
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined)
      return
    }
    const element = targetRef.current ?? document.documentElement
    if (typeof element.requestFullscreen !== 'function') return
    void element.requestFullscreen().catch(() => undefined)
  }, [targetRef])

  return { isFullscreen, supported, toggle }
}
