import { useRef, useState } from 'react'
import { useDismiss } from '../hooks/useDismiss'
import { useAudioCapture } from '../providers/audio-context'
import { ErrorNotice } from './ErrorNotice'
import {
  ChevronDownIcon,
  CloseIcon,
  MicIcon,
  MonitorIcon,
  SlidersIcon,
  StopIcon,
  WaveIcon,
} from './icons'
import { LiveMeters } from './LiveMeters'

interface AudioPanelProps {
  open: boolean
  onToggle: () => void
  onClose: () => void
}

/** Audio status pill plus a popover for selecting and monitoring the audio source. */
export function AudioPanel({ open, onToggle, onClose }: AudioPanelProps) {
  const anchorRef = useRef<HTMLDivElement>(null)
  useDismiss(anchorRef, open, onClose)

  const {
    status,
    activeCapture,
    devices,
    error,
    systemSupported,
    inputSupported,
    startSystemAudio,
    startInput,
    stop,
    clearError,
  } = useAudioCapture()

  const [selectedDeviceId, setSelectedDeviceId] = useState('')

  const live = status === 'live'
  const requesting = status === 'requesting'
  const selectValue = selectedDeviceId || devices[0]?.deviceId || ''
  const inputActive = activeCapture?.kind === 'input'
  const selectedInputLive = inputActive && activeCapture?.deviceId === selectValue

  const dotClass = live
    ? 'pill__dot pill__dot--live'
    : requesting
      ? 'pill__dot pill__dot--warn'
      : status === 'error'
        ? 'pill__dot pill__dot--error'
        : 'pill__dot pill__dot--idle'

  const pillLabel = live
    ? activeCapture?.kind === 'system'
      ? 'System audio live'
      : 'Input audio live'
    : requesting
      ? 'Waiting for audio…'
      : status === 'error'
        ? 'Audio needs attention'
        : 'Add audio'

  const handleStartInput = () => {
    if (!selectValue) return
    void startInput(selectValue)
  }

  return (
    <div className="panel-anchor" ref={anchorRef}>
      <button
        type="button"
        className={`pill${open ? ' is-open' : ''}${live ? ' is-live' : ''}`}
        onClick={onToggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="audio-panel"
        title="Capture and analyse audio from this PC"
      >
        <span className={dotClass} aria-hidden="true" />
        <WaveIcon size={15} className="pill__icon" />
        <span className="pill__text">{pillLabel}</span>
        {requesting ? (
          <span className="spinner spinner--xs" aria-hidden="true" />
        ) : (
          <ChevronDownIcon size={14} className="pill__chevron" />
        )}
      </button>

      {open ? (
        <div className="popover" id="audio-panel" role="dialog" aria-label="Audio capture">
          <div className="popover__head">
            <h2 className="popover__title">
              <WaveIcon size={18} /> Audio input
            </h2>
            <button type="button" className="icon-btn icon-btn--sm" onClick={onClose} aria-label="Close audio panel">
              <CloseIcon size={16} />
            </button>
          </div>

          {error ? <ErrorNotice message={error} onDismiss={clearError} /> : null}

          <section className="audio-section">
            <div className="audio-section__head">
              <h3 className="audio-section__title">
                <MonitorIcon size={16} /> System audio
              </h3>
              {activeCapture?.kind === 'system' ? (
                <span className="badge badge--live">
                  <span className="pill__dot pill__dot--live" aria-hidden="true" /> Live
                </span>
              ) : null}
            </div>
            <p className="audio-section__text">
              Capture whatever this PC is playing — Spotify desktop, the web player, or any other app.
            </p>
            {systemSupported ? (
              activeCapture?.kind === 'system' ? (
                <div className="popover__actions popover__actions--start">
                  <button type="button" className="btn btn--primary" onClick={stop}>
                    <StopIcon size={13} /> Stop listening
                  </button>
                  <span className="audio-capture-label">
                    Analysing <strong>{activeCapture.label}</strong>
                  </span>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn--primary"
                    onClick={() => {
                      void startSystemAudio()
                    }}
                    disabled={requesting}
                  >
                    {requesting ? (
                      <span className="spinner spinner--sm" aria-hidden="true" />
                    ) : (
                      <MonitorIcon size={16} />
                    )}
                    {requesting ? 'Waiting for the share picker…' : 'Share system audio'}
                  </button>
                  <p className="popover__hint">
                    In the browser picker choose a <strong>screen</strong> (or the <strong>Spotify tab</strong>), then
                    switch on <strong>“Share system audio”</strong> or <strong>“Share tab audio”</strong>. Without
                    that toggle the browser shares no sound at all.
                  </p>
                </>
              )
            ) : (
              <p className="popover__note">
                System audio capture needs a Chromium browser (Chrome or Edge on desktop) over HTTPS or localhost.
              </p>
            )}
          </section>

          <section className="audio-section">
            <div className="audio-section__head">
              <h3 className="audio-section__title">
                <MicIcon size={16} /> Audio inputs
              </h3>
              {inputActive ? (
                <span className="badge badge--live">
                  <span className="pill__dot pill__dot--live" aria-hidden="true" /> Live
                </span>
              ) : null}
            </div>
            <p className="audio-section__text">
              Use a microphone, line-in, Stereo Mix or a virtual audio cable as the source.
            </p>
            {inputSupported ? (
              <>
                <div className="audio-device-row">
                  <label className="sr-only" htmlFor="audio-device-select">
                    Audio input device
                  </label>
                  <select
                    id="audio-device-select"
                    className="select"
                    value={selectValue}
                    onChange={(event) => setSelectedDeviceId(event.target.value)}
                    disabled={requesting || devices.length === 0}
                  >
                    {devices.length === 0 ? (
                      <option value="">No inputs detected</option>
                    ) : (
                      devices.map((device) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.label}
                        </option>
                      ))
                    )}
                  </select>
                  {selectedInputLive ? (
                    <button type="button" className="btn" onClick={stop}>
                      <StopIcon size={13} /> Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      onClick={handleStartInput}
                      disabled={requesting || !selectValue}
                    >
                      {requesting ? (
                        <span className="spinner spinner--sm" aria-hidden="true" />
                      ) : (
                        <MicIcon size={15} />
                      )}
                      {inputActive ? 'Switch input' : 'Listen'}
                    </button>
                  )}
                </div>
                <p className="popover__hint">
                  Device names appear after the first permission prompt. Inputs such as “Stereo Mix” or “CABLE
                  Output” can capture system sound too.
                </p>
              </>
            ) : (
              <p className="popover__note">This browser does not expose microphone capture.</p>
            )}
          </section>

          <section className="audio-section audio-section--meters">
            <div className="audio-section__head">
              <h3 className="audio-section__title">
                <SlidersIcon size={16} /> Live analysis
              </h3>
              <span className="audio-section__meta">{live ? 'Real-time FFT · 2048' : 'Idle'}</span>
            </div>
            <LiveMeters />
            {!live ? (
              <p className="popover__hint">
                Start system audio or an input to see bass, midrange, treble and energy respond to the real signal.
              </p>
            ) : null}
          </section>

          <p className="popover__note">
            Everything is analysed locally in your browser with the Web Audio API. Nothing is recorded or uploaded.
          </p>
        </div>
      ) : null}
    </div>
  )
}
