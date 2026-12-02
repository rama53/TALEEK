'use client'

import { useEffect, useState } from 'react'
import type { Language } from './copy'

type Report = { summary: string; findings: { section: string; quote: string; problem: string; fix: string }[] }

export function CvReview({ cv, role, job, language, token }: {
  cv: string; role: string; job: string; language: Language; token: string | null
}) {
  const ar = language === 'ar'
  const [report, setReport] = useState<Report | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setReport(null)
    setFailed(false)
    async function load() {
      const api = process.env.NEXT_PUBLIC_TALEEQ_API_URL
      if (!api) throw new Error('API unavailable')
      const response = await fetch(api.replace(/\/$/, '') + '/ai/interview/cv-review', {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: JSON.stringify({ cv: cv.slice(0, 16000).replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[email]'), role: role.slice(0, 200), job: job.slice(0, 12000), language }),
      })
      if (!response.ok) throw new Error('CV review unavailable')
      const result: Report = await response.json()
      if (!controller.signal.aborted) setReport(result)
    }
    void load().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [cv, role, job, language, token, attempt])
  return <section className="overflow-hidden rounded-2xl bg-white">
    <header className="border-b border-[#c4d3e4] bg-[#e8eff8] p-5">
      <h2 className="text-xl font-bold">{ar ? 'مراجعة سيرتك الذاتية بالذكاء الاصطناعي' : 'AI review of your CV'}</h2>
      {report && <p className="mt-2">{report.summary}</p>}
    </header>
    <div className="space-y-4 p-5" aria-live="polite">
      {!report && (failed ? <div>{ar ? 'تعذّر تحليل السيرة.' : 'CV review unavailable.'} <button type="button" className="underline" onClick={() => setAttempt(n => n + 1)}>{ar ? 'حاول مجددًا' : 'Retry'}</button></div> : <p>{ar ? 'جارٍ قراءة السيرة وتحديد العبارات التي تحتاج تعديلًا…' : 'Reviewing your CV…'}</p>)}
      {report?.findings.map((item, i) => <article key={i} className="rounded-xl border border-slate-200 p-4">
        <h3 className="font-bold">{item.section}</h3>
        <blockquote dir="auto" className="my-3 border-s-4 border-[#b75b35] bg-[#fcf1e8] px-4 py-2">{item.quote}</blockquote>
        <p>{item.problem}</p>
        <div className="mt-3 rounded-lg bg-[#e9f6ef] p-3"><strong>{ar ? 'التعديل المقترح' : 'Suggested fix'}</strong><p dir="auto">{item.fix}</p></div>
      </article>)}
    </div>
  </section>
}
