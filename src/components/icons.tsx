import type { ReactNode, SVGProps } from 'react'

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> {
  size?: number
}

function Icon({ size = 18, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

export function SpotifyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9.4" />
      <path d="M7.1 9.7c3.3-1 6.8-.6 9.7 1" />
      <path d="M7.8 12.7c2.7-.7 5.5-.4 7.9 1" />
      <path d="M8.5 15.6c2.1-.5 4.2-.3 6.1.9" />
    </Icon>
  )
}

export function WaveIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3" />
    </Icon>
  )
}

export function FullscreenIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    </Icon>
  )
}

export function ExitFullscreenIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 4v3.5A1.5 1.5 0 0 1 7.5 9H4M20 9h-3.5A1.5 1.5 0 0 1 15 7.5V4M15 20v-3.5a1.5 1.5 0 0 1 1.5-1.5H20M4 15h3.5A1.5 1.5 0 0 1 9 16.5V20" />
    </Icon>
  )
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m6 6 12 12M18 6 6 18" />
    </Icon>
  )
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m6 9 6 6 6-6" />
    </Icon>
  )
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Icon>
  )
}

export function CopyIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M5 15V7.5A2.5 2.5 0 0 1 7.5 5H15" />
    </Icon>
  )
}

export function RefreshIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M20 11a8 8 0 0 0-14.5-4.6L4 8.2M4 4v4.2h4.2M4 13a8 8 0 0 0 14.5 4.6L20 15.8M20 20v-4.2h-4.2" />
    </Icon>
  )
}

export function AlertIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3.6 21.4 20H2.6L12 3.6Z" />
      <path d="M12 9.6v4.4" />
      <circle cx="12" cy="17.1" r="0.9" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function PlayIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 5.4v13.2L19 12 8 5.4Z" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function PauseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function MusicIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 18V6l10-2v12" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="16.5" cy="16" r="2.5" />
    </Icon>
  )
}

export function ExternalLinkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14 4h6v6M20 4l-9 9M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
    </Icon>
  )
}

export function SparklesIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M11 4.2 12.7 9l4.8 1.7-4.8 1.7L11 17.2l-1.7-4.8L4.5 10.7 9.3 9 11 4.2Z" />
      <path d="M18.5 15.5v3.6M16.7 17.3h3.6" />
    </Icon>
  )
}

export function LiquidIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3.2c3.4 4 6 7 6 10.3a6 6 0 0 1-12 0c0-3.3 2.6-6.3 6-10.3Z" />
      <path d="M9.4 13.8a2.7 2.7 0 0 0 2.4 2.7" />
    </Icon>
  )
}

export function GeometryIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 2.6 20.6 7.3v9.4L12 21.4l-8.6-4.7V7.3L12 2.6Z" />
      <path d="M12 7.2 16.6 9.8v4.4L12 16.8l-4.6-2.6V9.8L12 7.2Z" />
    </Icon>
  )
}

export function ParticlesIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 16.5c3.2-5.2 9.2-7.4 15-4.4" opacity="0.55" />
      <circle cx="6.2" cy="7.2" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12.4" cy="5.4" r="1" fill="currentColor" stroke="none" />
      <circle cx="17.8" cy="8.6" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="10.2" cy="11.6" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="15.2" cy="13.4" r="0.95" fill="currentColor" stroke="none" />
      <circle cx="7.6" cy="14.2" r="0.85" fill="currentColor" stroke="none" />
      <circle cx="19.2" cy="16.4" r="1.05" fill="currentColor" stroke="none" />
      <circle cx="12.6" cy="18.4" r="1.2" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function MonitorIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <path d="M8.5 20h7M12 16.5V20" />
      <path d="M8.2 9.8c2.3-1 4.9-.8 7.2.6M9.2 12.2c1.6-.6 3.4-.5 5 .5" />
    </Icon>
  )
}

export function MicIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" />
    </Icon>
  )
}

export function StopIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="6.5" y="6.5" width="11" height="11" rx="2.2" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function SlidersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </Icon>
  )
}
