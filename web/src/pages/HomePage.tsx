import { ArrowRight, Check, Copy, Download, MapPin, Users } from 'lucide-react'
import { PipelineTopology } from '../components/PipelineTopology'
import { ProfilePhoto } from '../components/ProfilePhoto'
import { usePortfolioData } from '../data/portfolioStore'
import { useVisitorCount } from '../hooks/useVisitorCount'

interface HomePageProps {
  copied: boolean
  onCopyEmail: () => void
  onNavigate: (path: string) => void
}

export function HomePage({ copied, onCopyEmail, onNavigate }: HomePageProps) {
  const { profile: PROFILE } = usePortfolioData()
  const { total: visitorCount, currentHourCount, hourLabel } = useVisitorCount()

  return (
    <section className="py-10 sm:py-14">
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-8">
        {/* Top Full-Width Breathing Hero */}
        <div className="max-w-3xl">
          {/* Compact Mobile Identity Block (shown only on < md where sidebar is in drawer) */}
          <div className="mb-6 flex items-center gap-4 md:hidden">
            <ProfilePhoto name={PROFILE.name} photoUrl={PROFILE.photoUrl} size="compact" />
            <div>
              <div className="text-base font-semibold tracking-tight text-neutral-950 dark:text-neutral-50">
                {PROFILE.name}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                <span className="font-medium">{PROFILE.role}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 font-mono">
                  <MapPin className="h-3 w-3" strokeWidth={1.8} />
                  {PROFILE.location}
                </span>
              </div>
              <div
                className="mt-1 flex items-center gap-1 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-500"
                title={
                  currentHourCount !== null
                    ? `Aggregated site visitors (1h cookie, 10s dwell) | ${hourLabel}: +${currentHourCount}`
                    : 'Aggregated site visitors (1h cookie, 10s dwell)'
                }
              >
                <Users className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                <span>
                  {visitorCount === null
                    ? '-- visitors'
                    : `${visitorCount.toLocaleString()} ${visitorCount === 1 ? 'visitor' : 'visitors'}`}
                </span>
              </div>
            </div>
          </div>

          <div className="mb-5 hidden items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700 shadow-2xs md:inline-flex dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span>{PROFILE.availability}</span>
          </div>

          <h1 className="text-3xl font-semibold leading-[1.08] tracking-[-0.03em] text-neutral-950 sm:text-4xl lg:text-[2.75rem] dark:text-neutral-50">
            {PROFILE.headline}
          </h1>

          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-neutral-600 sm:text-base dark:text-neutral-300">
            {PROFILE.summary}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/projects')}
              className="inline-flex items-center gap-2 rounded-lg bg-neutral-950 px-5 py-2.5 text-xs font-medium text-neutral-50 shadow-xs transition-all hover:-translate-y-0.5 hover:bg-neutral-800 hover:shadow-md dark:bg-neutral-50 dark:text-neutral-950 dark:hover:bg-neutral-200"
            >
              <span>Explore Projects</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>

            {PROFILE.resumeUrl && (
              <a
                href={PROFILE.resumeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-xs font-medium text-neutral-800 shadow-2xs transition-all hover:-translate-y-0.5 hover:border-neutral-950 hover:shadow-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-400"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>Resume (PDF)</span>
              </a>
            )}

            <button
              type="button"
              onClick={onCopyEmail}
              className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-xs font-medium text-neutral-800 shadow-2xs transition-all hover:-translate-y-0.5 hover:border-neutral-950 hover:shadow-sm dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-400"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Email Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Copy Email</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="mt-9 grid grid-cols-1 gap-4 border-y border-neutral-200 py-5 sm:grid-cols-3 dark:border-neutral-800">
          {PROFILE.metrics.map((metric) => (
            <div key={metric.label} className="flex items-baseline justify-between sm:block">
              <div className="font-mono text-2xl font-semibold tracking-tight tabular-nums text-neutral-950 dark:text-neutral-50">
                {metric.value}
              </div>
              <div className="mt-0.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                {metric.label}
              </div>
            </div>
          ))}
        </div>

        {/* Full-Width Interactive Pipeline Architecture Showcase */}
        <div className="mt-9">
          <PipelineTopology />
        </div>
      </div>
    </section>
  )
}
