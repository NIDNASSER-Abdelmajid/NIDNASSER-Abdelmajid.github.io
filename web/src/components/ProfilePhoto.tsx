import { useEffect, useRef, useState } from 'react'

interface ProfilePhotoProps {
  name: string
  photoUrl?: string
  size?: 'sidebar' | 'compact'
}

interface TiltState {
  rotateX: number
  rotateY: number
  glareX: number
  glareY: number
  hovering: boolean
}

const DEFAULT_TILT: TiltState = {
  rotateX: 0,
  rotateY: 0,
  glareX: 50,
  glareY: 50,
  hovering: false,
}

export function ProfilePhoto({ name, photoUrl, size = 'sidebar' }: ProfilePhotoProps) {
  const [imgError, setImgError] = useState(false)
  const [tilt, setTilt] = useState<TiltState>(DEFAULT_TILT)
  const frameRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setImgError(false)
  }, [photoUrl])

  const isCompact = size === 'compact'
  const frameClass = isCompact ? 'h-16 w-16 rounded-xl' : 'h-28 w-28 rounded-xl'
  const cornerSize = isCompact ? 'h-2 w-2' : 'h-2.5 w-2.5'

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }
    const el = frameRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height

    const maxTilt = isCompact ? 10 : 14
    const rotateY = (px - 0.5) * 2 * maxTilt
    const rotateX = (0.5 - py) * 2 * maxTilt

    setTilt({
      rotateX,
      rotateY,
      glareX: Math.round(px * 100),
      glareY: Math.round(py * 100),
      hovering: true,
    })
  }

  const handleMouseLeave = () => {
    setTilt(DEFAULT_TILT)
  }

  if (photoUrl && !imgError) {
    return (
      <div
        ref={frameRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={{
          transform: tilt.hovering
            ? `perspective(600px) rotateX(${tilt.rotateX.toFixed(2)}deg) rotateY(${tilt.rotateY.toFixed(2)}deg) scale3d(1.04, 1.04, 1.04)`
            : 'perspective(600px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)',
          transition: tilt.hovering
            ? 'transform 90ms ease-out, box-shadow 200ms ease-out'
            : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 300ms ease-out',
        }}
        className={`relative overflow-hidden border border-neutral-300 bg-neutral-100 will-change-transform dark:border-neutral-700 dark:bg-neutral-900 ${
          tilt.hovering ? 'shadow-lg shadow-black/20 dark:shadow-black/50' : 'shadow-xs'
        } ${frameClass}`}
      >
        <img
          src={photoUrl}
          alt={name}
          onError={() => setImgError(true)}
          className="h-full w-full object-cover grayscale"
        />

        {/* Static subtle glass top-edge sheen */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 rounded-xl"
          style={{
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.06) 38%, rgba(255,255,255,0) 60%)',
          }}
        />

        {/* Dynamic mouse-following glossy specular reflection */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 rounded-xl transition-opacity duration-200"
          style={{
            opacity: tilt.hovering ? 1 : 0,
            background: `radial-gradient(circle at ${tilt.glareX}% ${tilt.glareY}%, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.12) 32%, rgba(255,255,255,0) 68%)`,
          }}
        />

        {/* Inner rim contrast */}
        <span className="pointer-events-none absolute inset-0 z-10 rounded-xl ring-1 ring-inset ring-white/25 dark:ring-white/20" />

        {/* Camera viewfinder corner brackets on top of the image */}
        <span
          className={`pointer-events-none absolute top-1.5 left-1.5 z-20 border-t-[1.5px] border-l-[1.5px] border-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${cornerSize}`}
        />
        <span
          className={`pointer-events-none absolute top-1.5 right-1.5 z-20 border-t-[1.5px] border-r-[1.5px] border-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${cornerSize}`}
        />
        <span
          className={`pointer-events-none absolute bottom-1.5 left-1.5 z-20 border-b-[1.5px] border-l-[1.5px] border-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${cornerSize}`}
        />
        <span
          className={`pointer-events-none absolute right-1.5 bottom-1.5 z-20 border-r-[1.5px] border-b-[1.5px] border-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)] ${cornerSize}`}
        />
      </div>
    )
  }

  return (
    <div
      aria-label={`${name} portrait placeholder`}
      className={`bg-blueprint-grid relative flex flex-col items-center justify-center overflow-hidden border border-dashed border-neutral-300 bg-neutral-100/80 text-neutral-500 dark:border-neutral-700 dark:bg-neutral-900/90 dark:text-neutral-400 ${frameClass}`}
    >
      {/* Subtle monochrome viewfinder corner marks */}
      <span
        className={`pointer-events-none absolute top-1.5 left-1.5 border-t border-l border-neutral-400 dark:border-neutral-500 ${cornerSize}`}
      />
      <span
        className={`pointer-events-none absolute top-1.5 right-1.5 border-t border-r border-neutral-400 dark:border-neutral-500 ${cornerSize}`}
      />
      <span
        className={`pointer-events-none absolute bottom-1.5 left-1.5 border-b border-l border-neutral-400 dark:border-neutral-500 ${cornerSize}`}
      />
      <span
        className={`pointer-events-none absolute right-1.5 bottom-1.5 border-r border-b border-neutral-400 dark:border-neutral-500 ${cornerSize}`}
      />

      <svg
        viewBox="0 0 64 64"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={isCompact ? 'h-8 w-8' : 'h-11 w-11'}
      >
        <circle cx="32" cy="23" r="9.5" />
        <path d="M14 53c1.8-9.8 9-15.5 18-15.5s16.2 5.7 18 15.5" />
      </svg>

      {!isCompact && (
        <span className="mt-1.5 rounded bg-neutral-200/80 px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
          Photo
        </span>
      )}
    </div>
  )
}
