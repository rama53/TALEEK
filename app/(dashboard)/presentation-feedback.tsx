'use client'

import { useEffect } from 'react'
import { presentationCoverage, sampleVoice, summarizePitch, summarizeDelivery, type VoiceSamples } from '@/lib/presentation-feedback'
import type { Language } from './copy'

export function PresentationVoiceMonitor({ samples }: { samples: VoiceSamples }) {
  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    let timer: number | undefined

    async function start() {
      try {
        const sourceStream = await navigator.mediaDevices.getUserMedia({ audio: true })
        if (cancelled) {
          sourceStream.getTracks().forEach((track) => track.stop())
          return
        }
        samples.segment = (samples.segment ?? 0) + 1
        samples.lastFrameAt = undefined
        samples.heardSpeech = false
        samples.pendingSilenceMs = 0
        stream = sourceStream
        context = new AudioContext()
        const analyser = context.createAnalyser()
        analyser.fftSize = 2048
        context.createMediaStreamSource(stream).connect(analyser)
        await context.resume()
        if (cancelled) return
        const frame = new Float32Array(analyser.fftSize)
        const sampleRate = context.sampleRate
        timer = window.setInterval(() => {
          analyser.getFloatTimeDomainData(frame)
          sampleVoice(samples, frame, sampleRate)
        }, 250)
      } catch {
        stream?.getTracks().forEach((track) => track.stop())
      }
    }

    void start()
    return () => {
      cancelled = true
      window.clearInterval(timer)
      stream?.getTracks().forEach((track) => track.stop())
      if (context && context.state !== 'closed') void context.close().catch(() => {})
    }
  }, [samples])
  return null
}

export function PresentationFeedback({ transcript, slides, voice, language, showContent = true }: {
  transcript: string
  slides: string[]
  voice: VoiceSamples
  language: Language
  showContent?: boolean
}) {
  const ar = language === 'ar'
  const words = transcript.match(/[\p{L}\p{N}]+/gu)?.length ?? 0
  const coverage = presentationCoverage(transcript, slides)
  const covered = coverage.filter((slide) => slide.covered)
  const coverageUnclear = coverage.length > 0 && covered.length === 0
  const firstGap = coverage.find((slide) => !slide.covered)
  const example = /على سبيل المثال|مثلا|مثلًا|for example|for instance/iu.test(transcript)
  const pitch = summarizePitch(voice)
  const delivery = summarizeDelivery(voice, transcript)
  const strong = words >= 15 && example && (!coverage.length || covered.length >= Math.ceil(coverage.length / 2))
  return (
    <section className="mt-4 space-y-3 border-t border-slate-200 pt-4 text-sm">
      {showContent && <>
      <h3 className="text-base font-semibold">{ar ? 'تقييم المحتوى والشرح (محلي)' : 'Content and explanation (local)'}</h3>
      {words < 15 ? (
        <p>{ar ? 'النص قصير للحكم على الشرح. اشرح الفكرة وادعمها بمثال.' : 'The transcript is too short to assess the explanation. Explain the idea and support it with an example.'}</p>
      ) : coverageUnclear ? (
        <p>{ar ? 'ما قدرنا نقيّم ارتباط الشرح بالشرائح من النص المتاح. جرّب تذكر المصطلح الرئيسي وتشرحه بكلماتك.' : 'The available transcript is insufficient to assess slide coverage. Try naming the main term and explaining it in your own words.'}</p>
      ) : (
        <p>{strong
          ? (ar ? 'الشرح جيد وفق المؤشرات المتاحة: قدّمت مثالًا وغطّيت جزءًا من النقاط القابلة للتحليل.' : 'The explanation looks strong on the available indicators: you introduced an example and addressed the detected content.')
          : (ar ? 'الشرح بحاجة إلى دعم أوضح. اربط الفكرة بمثال محدد واشرح كيف يدعمها.' : 'The explanation needs clearer support. Give a concrete example and explain how it supports the point.')}</p>
      )}
      {covered.length > 0 && words > 0 && (
        <p>{ar ? 'شرائح ظهرت مصطلحاتها في كلامك:' : 'Slides with terms detected in your speech:'} {covered.length}/{coverage.length}.
          {firstGap && <> {ar ? 'راجع تغطية الشريحة' : 'Review slide'} {firstGap.index} · <bdi>{firstGap.phrase}</bdi></>}
        </p>
      )}
      {coverageUnclear && words > 0 && <p className="text-slate-500">{ar ? 'اختلاف لغة الشرائح عن التفريغ أو كتابة المصطلحات بتهجئة مختلفة ممكن يمنع المطابقة.' : 'Different languages or spellings in slides and speech can prevent keyword matching.'}</p>}
      {!coverageUnclear && <p className="text-slate-500">{ar ? 'المؤشرات تقديرية وتعتمد على النص المتاح وتطابق المصطلحات.' : 'Estimates use the available transcript and keyword overlap.'}</p>}
      </>}
      <h3 className="text-base font-semibold">{ar ? 'الأداء الصوتي' : 'Vocal delivery'}</h3>
      {(voice.timeline?.length ?? 0) >= 20 && <VoiceTimeline voice={voice} ar={ar} />}
      <p><strong>{ar ? 'سرعة الكلام: ' : 'Speaking pace: '}</strong>{delivery.words_per_minute === null ? (ar ? 'عينات غير كافية.' : 'Insufficient samples.') : (ar ? `حوالي ${delivery.words_per_minute} كلمة بالدقيقة؛ حافظ على سرعة تسمح بفهم الأفكار.` : `About ${delivery.words_per_minute} words per minute; aim for a pace that supports understanding.`)}</p>
      <p><strong>{ar ? 'الوقفات: ' : 'Pauses: '}</strong>{delivery.pauses === null ? (ar ? 'عينات غير كافية.' : 'Insufficient samples.') : (ar ? `رُصدت ${delivery.pauses} وقفات داخل الكلام، منها ${delivery.long_pauses} طويلة. استخدم الوقفات لإبراز الأفكار.` : `Detected ${delivery.pauses} internal pauses, including ${delivery.long_pauses} long pauses. Use pauses to emphasize ideas.`)}</p>
      <p><strong>{ar ? 'كلمات الحشوة: ' : 'Filler words: '}</strong>{delivery.possible_fillers === null ? (ar ? 'النص قصير للتحليل.' : 'Transcript too short.') : (ar ? `رُصدت ${delivery.possible_fillers} كلمات محتملة في التفريغ؛ بعضها قد يكون ذا معنى. جرّب وقفة قصيرة بدل الحشو.` : `Detected ${delivery.possible_fillers} possible fillers in the transcript; some may be meaningful. Try a short pause instead.`)}</p>
      <p><strong>{ar ? 'تنوع النبرة: ' : 'Pitch variation: '}</strong>{pitch === null
        ? (ar ? 'لا توجد عينات صوت واضحة كفاية لقياس تنويع النبرة.' : 'There are too few clear audio samples to estimate pitch variation.')
        : pitch < 2.5
          ? (ar ? 'تغيّر طبقة الصوت كان محدودًا. جرّب تمييز الكلمات المهمة بتنويع النبرة.' : 'Pitch variation was limited. Try varying your pitch to emphasize key words.')
          : (ar ? 'ظهر تنوّع في طبقة الصوت أثناء الشرح.' : 'Your pitch varied across the sampled speech.')}</p>
    </section>
  )
}

function VoiceTimeline({ voice, ar }: { voice: VoiceSamples; ar: boolean }) {
  const points = voice.timeline ?? []
  const duration = Math.max(1, points.at(-1)?.ms ?? 0)
  const x = (ms: number) => 12 + 296 * ms / duration
  const runs: { start: number; end: number; audible: boolean; segment: number }[] = []
  for (const p of points) {
    const last = runs.at(-1)
    if (last && last.audible === p.audible && last.segment === p.segment) last.end = p.ms
    else runs.push({ start: p.ms, end: p.ms, audible: p.audible, segment: p.segment })
  }
  const pitchPoints = points.filter(p => p.pitch !== null)
  const y = (hz: number) => 92 - 76 * Math.max(0, Math.min(1, (hz - 75) / 325))
  const paths: string[] = []
  let previous: typeof points[number] | undefined
  for (const p of points) {
    if (p.pitch === null) { previous = undefined; continue }
    if (!previous || previous.segment !== p.segment) paths.push(`M ${x(p.ms)} ${y(p.pitch)}`)
    else paths[paths.length - 1] += ` L ${x(p.ms)} ${y(p.pitch)}`
    previous = p
  }
  return <div className="space-y-4 rounded-xl bg-[#F0F4FA] p-4">
    {pitchPoints.length >= 12 && <div><h4 className="font-semibold">{ar ? 'تغيّر طبقة الصوت' : 'Pitch over time'}</h4>
      <svg viewBox="0 0 340 112" className="mt-2 w-full" role="img" aria-label={ar ? 'رسم طبقة الصوت' : 'Pitch chart'}>
        {[75, 200, 400].map(hz => <g key={hz}><line x1="12" x2="308" y1={y(hz)} y2={y(hz)} stroke="#CBD5E1"/><text x="312" y={y(hz)+3} fontSize="9" fill="#475569">{hz}</text></g>)}
        {paths.map((d,i) => <path key={i} d={d} fill="none" stroke="#315B82" strokeWidth="1.8"/>)}
      </svg><p className="text-xs text-slate-500">{ar ? 'طبقة الصوت بالهرتز، خلال فترات تشغيل المايك.' : 'Pitch in Hz during microphone-active intervals.'}</p></div>}
    <div><h4 className="font-semibold">{ar ? 'الكلام والوقفات' : 'Speech and pauses'}</h4>
      <svg viewBox="0 0 320 44" className="mt-2 w-full" role="img" aria-label={ar ? 'خط زمني للصوت والصمت' : 'Audio and silence timeline'}>
        {runs.map((run,i) => <rect key={i} x={x(run.start)} y="5" width={Math.max(.5,x(Math.min(duration,run.end+250))-x(run.start))} height="20" fill={run.audible ? '#599D85' : '#E7B16B'}/>)}
        <text x="12" y="39" fontSize="10" fill="#475569">0:00</text><text x="308" y="39" textAnchor="end" fontSize="10" fill="#475569">{Math.floor(duration/60000)}:{String(Math.floor(duration/1000)%60).padStart(2,'0')}</text>
      </svg>
      <div className="flex flex-wrap gap-4 text-xs"><span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-[#599D85]"/>{ar ? 'صوت' : 'Audio'}</span><span className="flex items-center gap-1"><span className="h-3 w-3 rounded bg-[#E7B16B]"/>{ar ? 'صمت تقديري' : 'Estimated silence'}</span></div>
      <p className="mt-2 text-xs text-slate-500">{ar ? 'فترات المايك متصلة في الرسم؛ لا يشمل الوقت بين الإجابات. الضوضاء قد تؤثر على القياس.' : 'Microphone intervals are concatenated; time between answers is excluded. Noise may affect detection.'}</p>
    </div>
  </div>
}
