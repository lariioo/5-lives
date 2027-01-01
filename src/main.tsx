import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

// Block pinch-to-zoom and double-tap zoom across iOS Safari / Android Chrome
if (typeof document !== 'undefined') {
  const preventGesture = (e: Event) => e.preventDefault()
  document.addEventListener('gesturestart', preventGesture, { passive: false })
  document.addEventListener('gesturechange', preventGesture, { passive: false })
  document.addEventListener('gestureend', preventGesture, { passive: false })

  // Block multi-finger pinch zoom (2+ touches)
  const preventPinch = (e: TouchEvent) => {
    if (e.touches.length > 1) {
      e.preventDefault()
    }
  }
  document.addEventListener('touchstart', preventPinch, { passive: false })
  document.addEventListener('touchmove', preventPinch, { passive: false })

  // Block double-tap zoom on iOS Safari while keeping input taps working
  let lastTouchEnd = 0
  document.addEventListener(
    'touchend',
    (e: TouchEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const now = Date.now()
      if (now - lastTouchEnd <= 300) {
        e.preventDefault()
      }
      lastTouchEnd = now
    },
    { passive: false },
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // Ignore SW registration failure in restricted contexts
    })
  })
}
