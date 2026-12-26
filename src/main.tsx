import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AudioCaptureProvider } from './providers/AudioCaptureProvider'
import { SpotifyProvider } from './providers/SpotifyProvider'
import './index.css'

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Root element #root was not found in index.html')
}

createRoot(rootElement).render(
  <StrictMode>
    <SpotifyProvider>
      <AudioCaptureProvider>
        <App />
      </AudioCaptureProvider>
    </SpotifyProvider>
  </StrictMode>,
)
