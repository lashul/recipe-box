const base = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
}

export function SearchIcon({ size = 20, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.4-3.4" />
    </svg>
  )
}

export function HeartIcon({ size = 20, filled = false, ...rest }) {
  return (
    <svg
      {...base}
      width={size}
      height={size}
      fill={filled ? 'currentColor' : 'none'}
      {...rest}
    >
      <path d="M12 20.5C9.2 18.4 3.5 14.4 3.5 9.4A4.9 4.9 0 0 1 8.4 4.5c1.5 0 2.8.7 3.6 1.8a4.4 4.4 0 0 1 3.6-1.8 4.9 4.9 0 0 1 4.9 4.9c0 5-5.7 9-8.5 11.1Z" />
    </svg>
  )
}

export function ClockIcon({ size = 16, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 1.8" />
    </svg>
  )
}

export function StarIcon({ size = 15, ...rest }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d="M12 2.8l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 2.8z" />
    </svg>
  )
}

export function UsersIcon({ size = 16, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M4 20a7 7 0 0 1 14 0" />
      <circle cx="11" cy="8" r="3.4" />
    </svg>
  )
}

export function XIcon({ size = 20, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}

export function ShuffleIcon({ size = 18, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M3.5 6.5h3.2c2.2 0 3.4 1.1 4.7 3l3 4.6c1.2 1.9 2.4 3 4.6 3h1.5" />
      <path d="M3.5 17.5h3.2c2.2 0 3.4-1.1 4.7-3l3-4.6c1.2-1.9 2.4-3 4.6-3h1.5" />
      <path d="m17.5 4 3 2.5-3 2.5M17.5 14.5l3 2.5-3 2.5" />
    </svg>
  )
}

export function PrinterIcon({ size = 18, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M7 9V4.5h10V9" />
      <path d="M7 17H5.5A1.5 1.5 0 0 1 4 15.5v-4A2.5 2.5 0 0 1 6.5 9h11a2.5 2.5 0 0 1 2.5 2.5v4a1.5 1.5 0 0 1-1.5 1.5H17" />
      <rect x="7" y="14" width="10" height="6" rx="1" />
      <path d="M8 12h.01" />
    </svg>
  )
}

export function ColumnsIcon({ size = 17, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M12 4.5v15" />
    </svg>
  )
}

export function ArrowUpRightIcon({ size = 16, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M7 17 17 7M8.5 7H17v8.5" />
    </svg>
  )
}

export function SparkleIcon({ size = 16, ...rest }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d="M12 2.5c.6 4.5 2.4 6.4 6.9 7-4.5.6-6.3 2.5-6.9 7-.6-4.5-2.4-6.4-6.9-7 4.5-.6 6.3-2.5 6.9-7Z" />
      <path d="M19.2 15c.3 2.2 1.2 3.1 3.3 3.4-2.1.3-3 1.2-3.3 3.4-.3-2.2-1.2-3.1-3.3-3.4 2.1-.3 3-1.2 3.3-3.4Z" opacity=".75" />
    </svg>
  )
}

export function CheckIcon({ size = 14, ...rest }) {
  return (
    <svg {...base} width={size} height={size} strokeWidth={2.4} {...rest}>
      <path d="m5 12.5 4.4 4.4L19 7.4" />
    </svg>
  )
}

export function ChevronIcon({ size = 16, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  )
}

export function SlidersIcon({ size = 16, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="17" r="2" />
    </svg>
  )
}

export function BookIcon({ size = 28, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11a2 2 0 0 1 2 2v15a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 1 4 15.5Z" />
      <path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v17a2 2 0 0 1 2-2h2.5a2.5 2.5 0 0 0 2.5-2.5Z" />
    </svg>
  )
}

export function PlusIcon({ size = 18, ...rest }) {
  return (
    <svg {...base} width={size} height={size} strokeWidth={2} {...rest}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function LinkIcon({ size = 17, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.1-2.1a4 4 0 0 0-5.7-5.7l-1.2 1.2" />
      <path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.1 2.1a4 4 0 0 0 5.7 5.7l1.2-1.2" />
    </svg>
  )
}

export function UploadIcon({ size = 18, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M12 16V4.5" />
      <path d="m7.5 9 4.5-4.5L16.5 9" />
      <path d="M4.5 15.5v2A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5v-2" />
    </svg>
  )
}

export function DownloadIcon({ size = 18, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M12 4.5V16" />
      <path d="m7.5 11 4.5 4.5 4.5-4.5" />
      <path d="M4.5 15.5v2A2.5 2.5 0 0 0 7 20h10a2.5 2.5 0 0 0 2.5-2.5v-2" />
    </svg>
  )
}

export function AlertIcon({ size = 16, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M12 3.5 21 19.5H3Z" />
      <path d="M12 9.5v4.2M12 16.8v.2" />
    </svg>
  )
}

export function TrashIcon({ size = 16, ...rest }) {
  return (
    <svg {...base} width={size} height={size} {...rest}>
      <path d="M4.5 6.5h15M9.5 6.5V4.8A1.3 1.3 0 0 1 10.8 3.5h2.4a1.3 1.3 0 0 1 1.3 1.3v1.7" />
      <path d="M6.5 6.5 7.4 20a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4l.9-13.5" />
    </svg>
  )
}
