export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5 font-semibold text-ink" style={{ fontSize: size * 0.72 }}>
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" fill="#0F6B45" />
        <path d="M8 22h16M10 22V15M16 22V10M22 22v-5" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      Buildlog
    </span>
  )
}
