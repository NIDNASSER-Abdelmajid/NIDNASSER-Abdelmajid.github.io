import { useState } from 'react'
import { ArrowUpRight, Check, Copy, Download, Mail, MapPin, Send, Terminal } from 'lucide-react'
import { GitHubIcon, LinkedInIcon } from '../components/BrandIcons'
import { usePortfolioData } from '../data/portfolioStore'

interface ContactPageProps {
  copied: boolean
  onCopyEmail: () => void
}

const FOCUS_TAGS = [
  'Databricks & Spark Lakehouses',
  'Airflow & Kafka Pipelines',
  'Star & Snowflake Warehousing',
  'Automated Web Extraction',
]

export function ContactPage({ copied, onCopyEmail }: ContactPageProps) {
  const { profile: PROFILE } = usePortfolioData()
  const [senderName, setSenderName] = useState('')
  const [senderEmail, setSenderEmail] = useState('')
  const [message, setMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formNotice, setFormNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setFormNotice(null)

    const name = senderName.trim()
    const email = senderEmail.trim()
    const body = message.trim()
    if (!name || !email || !body) return

    const endpoint = PROFILE.contactFormEndpoint?.trim()
    if (!endpoint) {
      const subject = encodeURIComponent(`Portfolio Inquiry from ${name}`)
      const mailBody = encodeURIComponent(`From: ${name} (${email})\n\n${body}`)
      window.location.href = `mailto:${PROFILE.email}?subject=${subject}&body=${mailBody}`
      setFormNotice({
        type: 'ok',
        text: 'Opened your mail client with the message pre-filled.',
      })
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ name, email, message: body }),
      })
      if (!res.ok) {
        setFormNotice({
          type: 'err',
          text: 'Could not send message. Please email directly instead.',
        })
        return
      }
      setSenderName('')
      setSenderEmail('')
      setMessage('')
      setFormNotice({ type: 'ok', text: 'Message sent. I will get back to you shortly.' })
    } catch {
      setFormNotice({
        type: 'err',
        text: 'Network error. Please copy the email address directly.',
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="py-10 sm:py-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-8">
        <div className="mb-10 border-b border-neutral-200 pb-8 dark:border-neutral-800">
          <div className="mb-2 flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
            <Terminal className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>06 // Connect</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl dark:text-neutral-50">
            Contact
          </h1>
          <p className="mt-2 text-sm sm:text-base text-neutral-600 dark:text-neutral-400">
            Open to Data Engineering roles and data platform collaborations.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-8 @4xl:grid-cols-12">
          {/* Inline Message Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xs sm:p-8 @4xl:col-span-7 dark:border-neutral-800 dark:bg-neutral-900/70"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-neutral-950 dark:text-neutral-50">
                Send a Direct Message
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2.5 py-0.5 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {PROFILE.availability}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Name
                </label>
                <input
                  type="text"
                  required
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="Your name"
                  className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-xs text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-50 dark:focus:border-neutral-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={senderEmail}
                  onChange={(e) => setSenderEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-xs text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-50 dark:focus:border-neutral-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                Message
              </label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Share role details, pipeline scope, or timeline..."
                className="mt-1.5 w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-neutral-950 placeholder:text-neutral-400 focus:border-neutral-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-50 dark:focus:border-neutral-400"
              />
            </div>

            {formNotice && (
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 font-mono text-xs text-neutral-800 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200">
                {formNotice.text}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-neutral-950 px-5 py-2.5 text-xs font-medium text-neutral-50 transition-colors hover:bg-neutral-800 disabled:opacity-60 dark:bg-neutral-50 dark:text-neutral-950 dark:hover:bg-neutral-200"
              >
                <Send className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>{submitting ? 'Sending...' : 'Send Message'}</span>
              </button>

              <button
                type="button"
                onClick={onCopyEmail}
                className="inline-flex items-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-xs font-medium text-neutral-900 transition-colors hover:border-neutral-950 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-neutral-400"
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

            <div className="border-t border-neutral-200 pt-5 dark:border-neutral-800">
              <div className="mb-2.5 font-mono text-[11px] uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                Core Scope
              </div>
              <div className="flex flex-wrap gap-2">
                {FOCUS_TAGS.map((tag) => (
                  <span
                    key={tag}
                    className="rounded bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-700 dark:bg-neutral-800/80 dark:text-neutral-300"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          </form>

          {/* Direct Channels & Resume */}
          <div className="space-y-5 @4xl:col-span-5">
            <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-2xs dark:border-neutral-800 dark:bg-neutral-900/70">
              <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Mail className="h-3.5 w-3.5" strokeWidth={1.8} />
                  Direct Email
                </span>
                <span className="inline-flex items-center gap-1 font-mono">
                  <MapPin className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {PROFILE.location}
                </span>
              </div>
              <a
                href={`mailto:${PROFILE.email}`}
                className="mt-2.5 block truncate rounded-lg bg-neutral-100/80 px-3.5 py-2.5 font-mono text-xs text-neutral-900 transition-colors hover:bg-neutral-200/70 dark:bg-neutral-950 dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                {PROFILE.email}
              </a>

              {PROFILE.resumeUrl && (
                <a
                  href={PROFILE.resumeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 flex w-full items-center justify-between rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-xs font-medium text-neutral-800 transition-colors hover:border-neutral-950 hover:text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:border-neutral-400 dark:hover:text-neutral-50"
                >
                  <span className="inline-flex items-center gap-2">
                    <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
                    <span>Download Resume (PDF)</span>
                  </span>
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                </a>
              )}
            </div>

            <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 bg-white shadow-2xs dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900/70">
              <a
                href={PROFILE.links.github}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between p-5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 sm:text-sm dark:text-neutral-200 dark:hover:bg-neutral-900"
              >
                <span className="inline-flex items-center gap-2.5">
                  <GitHubIcon className="h-4 w-4" />
                  GitHub (@NIDNASSER-Abdelmajid)
                </span>
                <ArrowUpRight className="h-4 w-4" strokeWidth={1.8} />
              </a>

              <a
                href={PROFILE.links.linkedin}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between p-5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 sm:text-sm dark:text-neutral-200 dark:hover:bg-neutral-900"
              >
                <span className="inline-flex items-center gap-2.5">
                  <LinkedInIcon className="h-4 w-4" />
                  LinkedIn (Abdelmajid NIDNASSER)
                </span>
                <ArrowUpRight className="h-4 w-4" strokeWidth={1.8} />
              </a>

              <a
                href={PROFILE.links.freelancer}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between p-5 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-50 sm:text-sm dark:text-neutral-200 dark:hover:bg-neutral-900"
              >
                <span>Freelancer (@NIDNASSER)</span>
                <ArrowUpRight className="h-4 w-4" strokeWidth={1.8} />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
