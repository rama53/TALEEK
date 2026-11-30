'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import type { FaceLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'
import { resetBodyTracking, sampleBodyFrame, sampleCameraFrame, type CameraSamples } from '@/lib/camera-feedback'
import type { VoiceSamples } from '@/lib/presentation-feedback'
import type { Language } from './copy'

export function CameraFeedback({ preview, samples, language, paused, analyzeBody, voice }: {
  preview: RefObject<HTMLVideoElement | null>
  samples: CameraSamples
  language: Language
  paused: boolean
  analyzeBody: boolean
  voice?: VoiceSamples
}) {
  const ar = language === 'ar'
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [bodyUnavailable, setBodyUnavailable] = useState(false)
  const poseLandmarker = useRef<PoseLandmarker | null>(null)
  const landmarker = useRef<FaceLandmarker | null>(null)

  useEffect(() => {
    let closed = false
    setStatus('loading')
    setBodyUnavailable(false)
    async function loadModel() {
      try {
        const { FaceLandmarker, FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
        const files = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm')
        if (closed) return
        const detector = await FaceLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task' },
          runningMode: 'VIDEO',
          numFaces: 1,
        })
        if (closed) detector.close()
        else {
          landmarker.current = detector
          setStatus('ready')
          if (analyzeBody) {
            const pose = await PoseLandmarker.createFromOptions(files, {
              baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task' },
              runningMode: 'VIDEO',
              numPoses: 1,
            }).catch(() => null)
            if (closed) pose?.close()
            else {
              poseLandmarker.current = pose
              setBodyUnavailable(!pose)
            }
          }
        }
      } catch {
        if (!closed) setStatus('unavailable')
      }
    }
    void loadModel()
    return () => {
      closed = true
      landmarker.current?.close()
      landmarker.current = null
      poseLandmarker.current?.close()
      poseLandmarker.current = null
    }
  }, [analyzeBody])

  useEffect(() => {
    if (status !== 'ready' || paused) return
    let previousFrame = -1
    let previousPoseSample = -Infinity
    let previousSample = -Infinity
    const timer = window.setInterval(() => {
      const video = preview.current
      const detector = landmarker.current
      if (!detector || !video || video.readyState < 2 || video.currentTime === previousFrame) return
      previousFrame = video.currentTime
      try {
        const now = performance.now()
        if (now - previousSample > 1000) {
          samples.turnedFrames = 0
          resetBodyTracking(samples)
        }
        previousSample = now
        const aspect = video.videoWidth / Math.max(1, video.videoHeight) || 1
        sampleCameraFrame(samples, detector.detectForVideo(video, now).faceLandmarks[0], aspect)
        if (poseLandmarker.current && now - previousPoseSample >= 500) {
          previousPoseSample = now
          try {
            const speaking = now - (voice?.lastVoicedAt ?? -Infinity) < 450
            sampleBodyFrame(samples, poseLandmarker.current.detectForVideo(video, now).landmarks[0], speaking, now, aspect)
          } catch {
            poseLandmarker.current.close()
            poseLandmarker.current = null
            setBodyUnavailable(true)
            resetBodyTracking(samples)
          }
        }
      } catch {
        setStatus('unavailable')
      }
    }, 250)
    return () => {
      window.clearInterval(timer)
      samples.turnedFrames = 0
      resetBodyTracking(samples)
    }
  }, [paused, preview, samples, status, voice])

  if (status === 'ready' && !bodyUnavailable) return null
  return (
    <p role="status" className="absolute end-4 bottom-28 rounded-lg bg-black/85 px-3 py-2 text-sm">
      {status === 'ready' && bodyUnavailable
        ? (ar ? 'تحليل الوجه يعمل، لكن تحليل الجسم غير متاح.' : 'Face analysis is active, but body analysis is unavailable.')
        : status === 'loading'
        ? (ar ? 'جاري تجهيز تحليل الكاميرا…' : 'Loading camera feedback…')
        : (ar ? 'تعذّر تشغيل تحليل الكاميرا. يمكنك متابعة العرض.' : 'Camera feedback is unavailable. You can keep presenting.')}
    </p>
  )
}

export function CameraFeedbackReport({ samples, previous, language, isInterview }: {
  samples: CameraSamples
  previous: CameraSamples | null
  language: Language
  isInterview: boolean
}) {
  const ar = language === 'ar'
  const t = (arabic: string, english: string) => ar ? arabic : english
  const available = samples.total >= 8
  const visibility = available ? samples.visible / samples.total : 0
  const strengths: string[] = []
  const improvements: string[] = []
  const limitations: string[] = []
  const faceReliable = available && samples.visible >= 8 && visibility >= 0.6
  if (available && visibility >= 0.8) strengths.push(t('ظل وجهك ظاهرًا في معظم عينات الكاميرا، مما ساعد على وضوح حضورك البصري.', 'Your face remained visible in most camera samples, supporting clear visual presence.'))
  else if (available) limitations.push(t('لم يظهر الوجه بوضوح في بعض العينات. تحقق من الإضاءة وموقع الكاميرا.', 'Your face was not clearly detected in some samples. Check lighting and camera placement.'))
  else limitations.push(t('لا توجد عينات كافية لتقييم حضورك أمام الكاميرا.', 'There are not enough samples to assess your camera presence.'))
  if (faceReliable && samples.sideTurns > 0) improvements.push(t('رُصدت التفاتات جانبية مستمرة. حاول إعادة توجيه وجهك نحو الكاميرا عند شرح النقاط المهمة.', 'Sustained sideways head turns were detected. Try facing the camera again when explaining key points.'))
  if (!isInterview) {
    const bodyReliable = samples.bodySamples >= 8 && samples.shouldersVisible >= 8 && samples.shouldersVisible / samples.bodySamples >= 0.6
    if (bodyReliable) {
      strengths.push(t('ظهر الكتفان بوضوح في معظم عينات الجسم.', 'Both shoulders were visible in most body samples.'))
      if (samples.sustainedTilts > 0) improvements.push(t('رُصد ميل جانبي مستمر للكتفين. جرّب وضعية مريحة ومتوازنة عند شرح الأفكار.', 'Sustained sideways shoulder tilt was detected. Try a comfortable, balanced posture while explaining ideas.'))
    } else limitations.push(t('لم تتوفر رؤية كافية للكتفين لتقييم وضعية الجسم.', 'Shoulder visibility was insufficient to assess posture.'))
    if (bodyReliable && samples.speakingHandSamples >= 6 && samples.handsVisible / samples.bodySamples >= 0.33) {
      if (samples.speakingGestures > 0) strengths.push(t('رُصدت حركات لليدين بالتزامن مع الكلام.', 'Hand movements were detected during voiced speech.'))
      else improvements.push(t('لم تُرصد حركات يد واضحة في عينات الكلام المتاحة. استخدم إيماءات طبيعية عندما تساعد على الشرح.', 'No distinct hand movements were detected in the available speech samples. Use natural gestures when they support your explanation.'))
    } else limitations.push(t('لا توجد بيانات كافية لتقييم الإيماءات. حسّن الإضاءة ووسّع إطار الكاميرا عند الحاجة.', 'There is insufficient data to assess gestures. Improve lighting and widen the camera frame if needed.'))
  }
  const comparison = available && previous && previous.total >= 8
    ? visibility - previous.visible / previous.total : null
  const sections = [
    { title: t('نقاط القوة', 'Strengths'), items: strengths, color: 'text-[#237A57]', bg: 'bg-[#EAF6EF]' },
    { title: t('فرص التحسين', 'Areas to improve'), items: improvements, color: 'text-[#92521E]', bg: 'bg-[#FFF3E4]' },
    { title: t('حدود التحليل', 'Measurement limitations'), items: limitations, color: 'text-slate-600', bg: 'bg-slate-100' },
  ]
  return (
    <section className="mt-4 space-y-4 border-t border-slate-200 pt-4">
      <h2 className="font-semibold text-[#182D43]">{isInterview ? t('الحضور أمام الكاميرا', 'Camera presence') : t('الحضور ولغة الجسد', 'Presence and body language')}</h2>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">{t('الانطباع العام', 'Overall observation')}</h3>
        <p className="text-sm text-slate-600">{!faceReliable ? t('البيانات البصرية محدودة، لذلك لا يمكن تقديم تقييم شامل للحضور.', 'Visual data is limited, so a comprehensive presence assessment is not possible.') : visibility >= 0.8 ? t('كان وجهك ظاهرًا خلال معظم العينات، ويمكن استخدام الملاحظات التالية لتحسين حضورك.', 'Your face was visible in most samples. Use the observations below to refine your presence.') : t('تم رصد وجهك في جزء من الجلسة، مع تفاوت في وضوح الرصد.', 'Your face was detected during part of the session, with varying visibility.')}</p>
      </div>
      {sections.filter(section => section.items.length > 0).map(section => (
        <div key={section.title} className={section.bg + ' rounded-xl p-3 space-y-2'}>
          <h3 className={section.color + ' text-sm font-semibold'}>{section.title}</h3>
          {section.items.map(item => <p key={item} className="text-sm text-slate-700">{item}</p>)}
        </div>
      ))}
      <div className="rounded-xl bg-[#E6EDF7] p-3 space-y-1">
        <h3 className="text-sm font-semibold text-[#315B82]">{t('هدف المحاولة القادمة', 'Next practice goal')}</h3>
        <p className="text-sm text-slate-700">{!faceReliable ? t('اضبط الإضاءة والكاميرا ثم جرّب جلسة قصيرة.', 'Adjust lighting and camera placement, then try a short session.') : isInterview ? t('تدرّب على إجابة لمدة دقيقة مع توجيه وجهك نحو الكاميرا بشكل طبيعي.', 'Practice a one-minute answer while naturally facing the camera.') : t('اشرح فكرة لمدة دقيقة بوضعية مريحة وإيماءات طبيعية تدعم كلامك.', 'Explain an idea for one minute with comfortable posture and natural gestures that support your words.')}</p>
      </div>
      {comparison !== null && Math.abs(comparison) >= 0.1 && <p className="text-xs text-slate-500">{comparison > 0 ? t('كان رصد الوجه أوضح من المحاولة السابقة.', 'Face detection was clearer than in the previous attempt.') : t('كان رصد الوجه أقل وضوحًا من المحاولة السابقة.', 'Face detection was less clear than in the previous attempt.')}</p>}
      <p className="text-xs text-slate-500">{t('هذه ملاحظات تقديرية من الكاميرا، وليست قياسًا للثقة أو التواصل البصري. قد تتأثر بالإضاءة وزاوية التصوير.', 'These are estimated camera observations, not measures of confidence or eye contact. Lighting and camera angle may affect them.')}</p>
    </section>
  )
}
