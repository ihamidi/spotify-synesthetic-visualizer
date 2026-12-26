import { AlertIcon, RefreshIcon } from './icons'

interface ErrorNoticeProps {
  message: string
  onDismiss?: () => void
  onRetry?: () => void
  retryLabel?: string
}

/** Inline, dismissible error banner shared by the Spotify and audio panels. */
export function ErrorNotice({ message, onDismiss, onRetry, retryLabel = 'Retry' }: ErrorNoticeProps) {
  return (
    <div className="alert" role="alert">
      <AlertIcon size={16} className="alert__icon" />
      <div className="alert__body">
        <p className="alert__text">{message}</p>
        {onRetry || onDismiss ? (
          <div className="alert__actions">
            {onRetry ? (
              <button type="button" className="btn btn--sm" onClick={onRetry}>
                <RefreshIcon size={13} /> {retryLabel}
              </button>
            ) : null}
            {onDismiss ? (
              <button type="button" className="btn btn--sm btn--ghost" onClick={onDismiss}>
                Dismiss
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  )
}
