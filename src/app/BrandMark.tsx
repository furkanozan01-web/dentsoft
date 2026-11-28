import { useId } from 'react'

// Kartvizitteki altın implant-diş işareti (taç + implant vidası)
export default function BrandMark({ className = '', height = 28 }: { className?: string; height?: number }) {
  const gid = `brandGold${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <svg
      height={height}
      width={(height * 40) / 56}
      viewBox="0 0 40 56"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#E7CB8B" />
          <stop offset="0.5" stopColor="#C9A24D" />
          <stop offset="1" stopColor="#A8832F" />
        </linearGradient>
      </defs>
      <path
        d="M10 24C6 19 3 14 4.5 9C6 4 12 2.5 17 4.5C19 5.3 20 7 20 7C20 7 21 5.3 23 4.5C28 2.5 34 4 35.5 9C37 14 34 19 30 24"
        stroke={`url(#${gid})`}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <g fill={`url(#${gid})`}>
        <rect x="11" y="27" width="18" height="4" rx="2" />
        <rect x="12" y="34" width="16" height="3.2" rx="1.6" />
        <rect x="13" y="39" width="14" height="3.2" rx="1.6" />
        <rect x="14" y="44" width="12" height="3.2" rx="1.6" />
        <rect x="15.5" y="49" width="9" height="3" rx="1.5" />
        <rect x="17.5" y="53" width="5" height="2.6" rx="1.3" />
      </g>
    </svg>
  )
}
