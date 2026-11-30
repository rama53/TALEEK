type Language = 'ar' | 'en'

const stopWords = new Set('about after also and are been can each for from have into more our that the their then these this those through was were what when which will with would أنت الى إلى ايضا تحت خلال ذلك سوف عند غير فقد فوق كان كما كيف لنا ليس ماذا مثل هذه هذا هنا هناك وهي وهو ومن على الذي التي العرض المقدمة الشريحة'.split(' '))

function terms(text: string) {
  const normalized = text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  return [...new Set((normalized.match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => word.length >= 3 && !stopWords.has(word) && !/^\p{N}+$/u.test(word)))]
}

export function presentationCoverage(transcript: string, slides: string[]) {
  const spoken = new Set(terms(transcript))
  return slides.flatMap((slide, index) => {
    const keywords = terms(slide)
    if (!keywords.length) return []
    const phrase = slide.trim().replace(/\s+/g, ' ').slice(0, 95).trim()
    const matches = keywords.filter((word) => spoken.has(word)).length
    return [{ index: index + 1, phrase, covered: matches >= Math.min(2, keywords.length), matches }]
  })
}

export function questionFromSlides(transcript: string, slides: string[], language: Language) {
  const [slide] = presentationCoverage(transcript, slides).sort((a, b) => a.matches - b.matches)
  if (!slide) return null
  const text = language === 'ar'
    ? `في الشريحة رقم ${slide.index} ورد «${slide.phrase}». ممكن توضح أهم نقطة فيه بمثال؟`
    : `Slide ${slide.index} mentions “${slide.phrase}.” Could you illustrate the main point with an example?`
  return { text, audio: null }
}

export type VoiceSamples = { voiced: number; pitch: number[]; lastVoicedAt?: number; activeMs?: number; pendingSilenceMs?: number; pauses?: number; longPauses?: number; lastFrameAt?: number; heardSpeech?: boolean; timeline?: { ms: number; pitch: number | null; audible: boolean; segment: number }[]; segment?: number }

export function sampleVoice(samples: VoiceSamples, frame: Float32Array, sampleRate: number, now = performance.now()) {
  // Decimate to keep the correlation small while preserving the speech pitch range.
  const stride = Math.max(1, Math.floor(sampleRate / 6000))
  let energy = 0
  for (let i = 0; i < frame.length; i += stride) energy += frame[i] ** 2
  const delta = samples.lastFrameAt === undefined ? 0 : now - samples.lastFrameAt
  samples.lastFrameAt = now
  const audible = Math.sqrt(energy / Math.ceil(frame.length / stride)) >= 0.015
  if (delta > 500) { samples.heardSpeech = false; samples.pendingSilenceMs = 0 }
  const step = delta > 0 && delta <= 500 ? delta : 0
  const point = { ms: (samples.timeline?.at(-1)?.ms ?? 0) + step, pitch: null as number | null, audible, segment: samples.segment ?? 0 }
  ;(samples.timeline ??= []).push(point)
  if (!audible) { if (samples.heardSpeech) samples.pendingSilenceMs = (samples.pendingSilenceMs ?? 0) + step; return }
  if (samples.heardSpeech) {
    const silence = samples.pendingSilenceMs ?? 0
    samples.activeMs = (samples.activeMs ?? 0) + silence + step
    if (silence >= 750) samples.pauses = (samples.pauses ?? 0) + 1
    if (silence >= 2000) samples.longPauses = (samples.longPauses ?? 0) + 1
  }
  samples.heardSpeech = true
  samples.pendingSilenceMs = 0
  samples.voiced++

  const rate = sampleRate / stride
  const minLag = Math.floor(rate / 400)
  const maxLag = Math.ceil(rate / 75)
  let previous = 0
  let peak = 0
  let period = 0
  for (let lag = minLag; lag <= maxLag; lag++) {
    let product = 0, left = 0, right = 0
    const offset = lag * stride
    for (let i = 0; i + offset < frame.length; i += stride) {
      const a = frame[i], b = frame[i + offset]
      product += a * b
      left += a * a
      right += b * b
    }
    const correlation = left && right ? product / Math.sqrt(left * right) : 0
    if (previous > 0.75 && correlation < previous && previous === peak) {
      point.pitch = rate / period
      samples.pitch.push(point.pitch)
      samples.lastVoicedAt = now
      return
    }
    if (correlation > peak) {
      peak = correlation
      period = lag
    }
    previous = correlation
  }
}

export function summarizePitch(samples: VoiceSamples) {
  if (samples.pitch.length < 12) return null
  const sorted = [...samples.pitch].sort((a, b) => a - b)
  const low = sorted[Math.floor(sorted.length * 0.1)]
  const high = sorted[Math.floor(sorted.length * 0.9)]
  return 12 * Math.log2(high / low)
}

export function summarizeDelivery(samples: VoiceSamples, transcript: string) {
  const tokens = transcript.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[\p{L}\p{N}]+/gu) ?? []
  const fillers = tokens.filter(word => /^(um+|uh+|erm+|umm+|امم+|ممم+|اا+|اهه+|يعني)$/u.test(word)).length
  const minutes = (samples.activeMs ?? 0) / 60000
  const reliable = minutes >= 0.25 && samples.voiced >= 20
  return { words_per_minute: reliable && tokens.length >= 15 ? Math.round(tokens.length / minutes) : null, pauses: reliable ? samples.pauses ?? 0 : null, long_pauses: reliable ? samples.longPauses ?? 0 : null, possible_fillers: tokens.length >= 15 ? fillers : null, pitch_variation_semitones: summarizePitch(samples) }
}
