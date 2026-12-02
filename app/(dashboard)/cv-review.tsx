'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, FileText, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { readPracticeDocument } from '@/lib/practice-files'
import type { Language } from './copy'

const api = process.env.NEXT_PUBLIC_TALEEQ_API_URL?.replace(/\/+$/, '')
const cvLimit = 16000
const roleLimit = 160
const jobLimit = 12000
const fileLimit = 12 * 1024 * 1024
const fieldClass = 'mt-2 block w-full rounded-xl border border-border bg-background p-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-70'

const criteria = {
  structure: { ar: 'ترتيب الأقسام ووضوح النص', en: 'Structure and readability' },
  skills: { ar: 'وضوح المهارات والخبرات', en: 'Clarity of skills and experience' },
  accomplishments: { ar: 'وضوح الإنجازات وأثرها', en: 'Evidence of accomplishments' },
} as const

type ReviewSource = { cv: string; role: string; jobDescription: string }

type CvReviewResult = {
  readiness_score: number
  match_score: number | null
  summary: string
  criteria: Record<keyof typeof criteria, number>
  strengths: string[]
  improvements: string[]
  matched_requirements: string[]
  missing_requirements: string[]
}

function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100
}

function isReview(value: unknown): value is CvReviewResult {
  if (!value || typeof value !== 'object') return false
  const review = value as Partial<CvReviewResult>
  if (!review.criteria || typeof review.criteria !== 'object') return false
  return isScore(review.readiness_score)
    && (review.match_score === null || isScore(review.match_score))
    && typeof review.summary === 'string' && Boolean(review.summary.trim())
    && (Object.keys(criteria) as (keyof typeof criteria)[]).every(key => isScore(review.criteria?.[key]))
    && [review.strengths, review.improvements, review.matched_requirements, review.missing_requirements]
      .every(list => Array.isArray(list) && list.every(item => typeof item === 'string' && Boolean(item.trim())))
}

const errorCopy: Record<number, Record<Language, string>> = {
  401: { ar: 'سجّلي الدخول من جديد لتكمّلي التحليل.', en: 'Sign in again to continue the review.' },
  403: { ar: 'سجّلي الدخول من جديد لتكمّلي التحليل.', en: 'Sign in again to continue the review.' },
  422: { ar: 'راجعي نص السيرة والحقول وحاولي مرة ثانية.', en: 'Check the CV text and fields, then try again.' },
  429: { ar: 'في ضغط على خدمة التحليل. جرّبي مرة ثانية بعد شوي.', en: 'The review service is busy. Try again in a moment.' },
  502: { ar: 'ما وصلتنا نتيجة كاملة من خدمة التحليل. جرّبي مرة ثانية.', en: 'The review service did not return a complete result. Try again.' },
  503: { ar: 'خدمة تحليل السيرة غير متاحة حاليًا.', en: 'The CV review service is unavailable right now.' },
}

function ScoreCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex min-w-0 items-center gap-4 rounded-2xl border border-border bg-background p-4 sm:p-5">
      <div
        className="grid size-[4.5rem] shrink-0 place-items-center rounded-full p-1.5 sm:size-20"
        style={{ background: `conic-gradient(${color} ${value}%, #e5e7eb 0)` }}
      >
        <span className="grid size-full place-items-center rounded-full bg-background text-lg font-bold tabular-nums text-[#142b49]" dir="ltr">
          {value}<span className="sr-only"> / 100</span>
        </span>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-[#142b49] sm:text-base">{label}</h3>
        <p className="mt-1 text-xs text-muted-foreground" aria-hidden="true" dir="ltr">/ 100</p>
      </div>
    </div>
  )
}

function FeedbackList({ title, items, ordered = false }: { title: string; items: string[]; ordered?: boolean }) {
  if (!items.length) return null
  const List = ordered ? 'ol' : 'ul'
  return (
    <div className={ordered ? 'rounded-xl bg-[#fff4e5] p-4' : 'rounded-xl bg-[#e9f5ef] p-4'}>
      <h3 className="font-semibold text-[#142b49]">{title}</h3>
      <List className={`mt-2 space-y-1.5 ps-5 text-sm leading-relaxed ${ordered ? 'list-decimal' : 'list-disc'}`}>
        {items.map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
      </List>
    </div>
  )
}

export function CvReview({ language, initialCv, initialRole, initialJobDescription, accessToken, onBack }: {
  language: Language
  initialCv: string
  initialRole: string
  initialJobDescription: string
  accessToken: string | null
  onBack: () => void
}) {
  const ar = language === 'ar'
  const [cv, setCv] = useState(() => initialCv.slice(0, cvLimit))
  const [role, setRole] = useState(() => initialRole.slice(0, roleLimit))
  const [jobDescription, setJobDescription] = useState(() => initialJobDescription.slice(0, jobLimit))
  const [result, setResult] = useState<CvReviewResult | null>(null)
  const [error, setError] = useState('')
  const [fileMessage, setFileMessage] = useState('')
  const [reading, setReading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [needsReview, setNeedsReview] = useState(false)
  const initialReview = useRef<ReviewSource | null>({ cv, role, jobDescription })
  const activeRequest = useRef<AbortController | null>(null)
  const fileRead = useRef(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const resultHeading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    heading.current?.focus()
    return () => {
      activeRequest.current?.abort()
      fileRead.current++
    }
  }, [])

  useEffect(() => {
    if (result) resultHeading.current?.focus()
  }, [result])

  const requestReview = useCallback(async (source: ReviewSource) => {
    if (!api || !accessToken || activeRequest.current || !source.cv.trim()) return

    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setNeedsReview(false)
    setError('')
    setResult(null)
    try {
      const response = await fetch(`${api}/ai/cv/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
        body: JSON.stringify({ cv: source.cv.trim(), role: source.role.trim(), job_description: source.jobDescription.trim(), language }),
      })
      if (controller.signal.aborted) return
      if (!response.ok) {
        setError(errorCopy[response.status]?.[language] ?? (ar ? 'تعذّر تحليل السيرة. جرّبي مرة ثانية.' : 'The CV review failed. Try again.'))
        return
      }
      const review: unknown = await response.json()
      if (controller.signal.aborted) return
      if (!isReview(review)) throw new Error('response')
      setResult(review)
    } catch (failure) {
      if (controller.signal.aborted) return
      setError(failure instanceof Error && failure.name === 'TimeoutError'
        ? (ar ? 'أخذ التحليل وقت أطول من المتوقع. جرّبي مرة ثانية.' : 'The review timed out. Try again.')
        : (ar ? 'تعذّر تحليل السيرة. جرّبي مرة ثانية.' : 'The CV review failed. Try again.'))
    } finally {
      if (activeRequest.current === controller && !controller.signal.aborted) {
        activeRequest.current = null
        setLoading(false)
      }
    }
  }, [accessToken, ar, language])

  useEffect(() => {
    // Cancel the scheduled request if React immediately cleans up this mount.
    const timer = window.setTimeout(() => {
      const source = initialReview.current
      initialReview.current = null
      if (source) void requestReview(source)
    }, 0)
    return () => window.clearTimeout(timer)
  }, [requestReview])

  async function loadFile(file: File) {
    const version = ++fileRead.current
    setReading(true)
    setFileMessage(ar ? 'جارٍ قراءة الملف…' : 'Reading the file…')
    try {
      if (file.size > fileLimit) throw new Error('size')
      const extracted = /\.txt$/i.test(file.name) ? await file.text() : await readPracticeDocument(file, cvLimit + 1)
      if (version !== fileRead.current) return
      if (!extracted.trim()) {
        setFileMessage(ar ? 'ما قدرنا نقرأ نص من الملف. الصقي النص أو اختاري ملف فيه نص قابل للتحديد.' : 'The file contained no readable text. Paste the text or choose a document with selectable text.')
        return
      }
      const fileCv = extracted.trim().slice(0, cvLimit)
      setCv(fileCv)
      setFileMessage(extracted.length > cvLimit
        ? (ar ? 'التحليل مبني على أول ١٦٬٠٠٠ حرف من الملف.' : 'The review uses the first 16,000 characters of the file.')
        : '')
      void requestReview({ cv: fileCv, role, jobDescription })
    } catch {
      if (version === fileRead.current) {
        setFileMessage(ar ? 'تعذّرت قراءة الملف. جرّبي PDF أو DOCX أو TXT بحجم حتى ١٢ ميغابايت.' : 'The file could not be read. Try a PDF, DOCX, or TXT up to 12 MB.')
      }
    } finally {
      if (version === fileRead.current) setReading(false)
    }
  }

  const unavailable = !api || !accessToken
  const canSubmit = Boolean(cv.trim() && (needsReview || error))
  const noMatch = jobDescription.trim()
    ? (ar ? 'ضيفي متطلبات واضحة من الإعلان حتى نقدر نقدّر المطابقة.' : 'Add specific requirements from the job description to estimate a match.')
    : (ar ? 'ضيفي وصف الوظيفة حتى تظهر درجة المطابقة.' : 'Add a job description to get a match score.')

  return (
    <section aria-labelledby="cv-review-title" className="mx-auto max-w-6xl space-y-5 rounded-3xl border border-border bg-card p-4 sm:p-8" dir={ar ? 'rtl' : 'ltr'}>
      <Button type="button" variant="outline" onClick={() => { activeRequest.current?.abort(); onBack() }}>
        <ArrowRight aria-hidden="true" className="size-4 ltr:rotate-180" />
        {ar ? 'رجوع لتقرير المقابلة' : 'Back to the interview report'}
      </Button>

      <header className="rounded-2xl bg-[#edf3f8] p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <FileText aria-hidden="true" className="size-6 shrink-0 text-[#315b82]" />
          <h2 ref={heading} tabIndex={-1} id="cv-review-title" className="text-xl font-bold text-[#142b49] sm:text-2xl">
            {ar ? 'تحليل السيرة الذاتية للفرز الآلي (ATS)' : 'CV review for applicant tracking systems (ATS)'}
          </h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {ar ? 'راجعي وضوح السيرة، وقارني خبراتك بمتطلبات وظيفة محددة.' : 'Check how clearly your CV is written and compare your experience with a specific job’s requirements.'}
        </p>
      </header>

      <form onSubmit={event => {
        event.preventDefault()
        if (canSubmit && !reading) void requestReview({ cv, role, jobDescription })
      }}>
        <fieldset disabled={loading || reading} className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-border p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="cv-review-text" className="font-semibold text-[#142b49]">{ar ? 'نص السيرة الذاتية' : 'CV text'}</label>
              <div className="relative inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
                <Upload aria-hidden="true" className="size-4" />
                <span aria-hidden="true">{ar ? 'اختاري ملف للتحليل' : 'Choose file to analyze'}</span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  aria-label={ar ? 'اختاري ملف PDF أو DOCX أو TXT لتحليله' : 'Choose a PDF, DOCX, or TXT CV file to analyze'}
                  className="absolute inset-0 w-full cursor-pointer opacity-0"
                  disabled={unavailable}
                  onChange={event => {
                    const file = event.currentTarget.files?.[0]
                    if (file) void loadFile(file)
                    event.currentTarget.value = ''
                  }}
                />
              </div>
            </div>
            <textarea
              id="cv-review-text" value={cv} dir="auto" rows={9} maxLength={cvLimit}
              placeholder={ar ? 'الصقي نص سيرتك أو اختاري ملف.' : 'Paste your CV text or choose a file.'}
              className={fieldClass}
              onChange={event => { setCv(event.target.value); setResult(null); setError(''); setNeedsReview(true) }}
            />
            {fileMessage && <p role="status" className="mt-2 text-sm text-muted-foreground">{fileMessage}</p>}
          </div>
          <div className="space-y-4 rounded-2xl border border-border p-4 sm:p-5">
            <label className="block text-sm font-semibold text-[#142b49]">
              {ar ? 'المسمّى الوظيفي (اختياري)' : 'Job title (optional)'}
              <input value={role} maxLength={roleLimit} dir="auto" className={fieldClass}
                onChange={event => { setRole(event.target.value); setResult(null); setError(''); setNeedsReview(true) }} />
            </label>
            <label className="block text-sm font-semibold text-[#142b49]">
              {ar ? 'وصف الوظيفة (اختياري)' : 'Job description (optional)'}
              <textarea value={jobDescription} maxLength={jobLimit} dir="auto" rows={6} className={fieldClass}
                placeholder={ar ? 'الصقي المهارات والخبرات المطلوبة من الإعلان.' : 'Paste the skills and experience required in the job ad.'}
                onChange={event => { setJobDescription(event.target.value); setResult(null); setError(''); setNeedsReview(true) }} />
            </label>
          </div>
        </fieldset>
        {unavailable && <p className="mt-3 text-sm text-muted-foreground">
          {ar ? 'التحليل يحتاج تسجيل الدخول واتصال بخدمة التحليل.' : 'The review needs a signed-in account and a connection to the review service.'}
        </p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
        {canSubmit && !loading && (
          <Button type="submit" disabled={unavailable || reading} className="mt-3 bg-[#193654] text-white hover:bg-[#274d70]">
            {error ? (ar ? 'جرّبي مرة ثانية' : 'Try again') : (ar ? 'حلّلي النص المعدّل' : 'Analyze edited text')}
          </Button>
        )}
        {loading && <p role="status" className="mt-3 text-sm text-muted-foreground">{ar ? 'جارٍ تحليل السيرة الذاتية…' : 'Analyzing your CV…'}</p>}
      </form>

      {result && (
        <section aria-labelledby="cv-review-result" className="space-y-4 rounded-2xl border border-border p-4 sm:p-6">
          <div>
            <h2 ref={resultHeading} tabIndex={-1} id="cv-review-result" className="text-lg font-bold text-[#142b49]">{ar ? 'نتيجة التحليل' : 'Review results'}</h2>
            <p className="mt-2 text-sm leading-relaxed" dir="auto">{result.summary}</p>
            <p className="mt-2 text-xs text-muted-foreground">
              {ar ? 'الدرجات تقدير تدريبي من النص المتاح. أنظمة التوظيف بتختلف بطريقة قراءة الملفات وفرزها.' : 'Scores are practice estimates based on the available text. Hiring systems differ in how they read and screen files.'}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScoreCard label={ar ? 'جاهزية السيرة للفرز' : 'CV readiness for screening'} value={result.readiness_score} color="#23765d" />
            {result.match_score === null ? (
              <div className="rounded-2xl border border-dashed border-border bg-background p-4 sm:p-5">
                <h3 className="font-semibold text-[#142b49]">{ar ? 'المطابقة مع الوظيفة' : 'Job match'}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{noMatch}</p>
              </div>
            ) : (
              <ScoreCard label={ar ? 'المطابقة مع الوظيفة' : 'Job match'} value={result.match_score} color="#315b82" />
            )}
          </div>
          <div className="rounded-xl border border-border p-4">
            <h3 className="font-semibold text-[#142b49]">{ar ? 'معايير جاهزية السيرة' : 'CV readiness criteria'}</h3>
            <ul className="mt-3 space-y-3">
              {(Object.keys(criteria) as (keyof typeof criteria)[]).map(key => {
                const value = result.criteria[key]
                return (
                  <li key={key}>
                    <div className="flex justify-between gap-4 text-sm">
                      <span>{criteria[key][language]}</span><strong dir="ltr" className="tabular-nums">{value} / 100</strong>
                    </div>
                    <div aria-hidden="true" className="mt-1.5 h-2 rounded-full bg-[#e8edf2]">
                      <div className="h-full rounded-full bg-[#315b82]" style={{ width: `${value}%` }} />
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FeedbackList title={ar ? 'نقاط القوة' : 'Strengths'} items={result.strengths} />
            <FeedbackList title={ar ? 'شو تحسّني أولًا' : 'What to improve first'} items={result.improvements} ordered />
            {result.match_score !== null && <>
              <FeedbackList title={ar ? 'متطلبات واضحة بالسيرة' : 'Requirements supported by the CV'} items={result.matched_requirements} />
              <FeedbackList title={ar ? 'متطلبات بحاجة لدليل أو توضيح' : 'Requirements that need evidence or clarification'} items={result.missing_requirements} />
            </>}
          </div>
        </section>
      )}
    </section>
  )
}
