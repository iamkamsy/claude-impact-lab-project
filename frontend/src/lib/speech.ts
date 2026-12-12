import { useCallback, useEffect, useState } from 'react'
import type { Check, MatchMethod } from './types'
import { matchConfidence } from './data'

/**
 * Read aloud with the browser's built-in speech. Only on-device voices are offered:
 * some browsers also list online voices (e.g. "Google ..." in Chrome) that send the
 * text to a server, and check details shouldn't leave this computer.
 */
export function useSpeech(rate: number, voiceURI: string) {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    if (!supported) return
    const load = () => setVoices(window.speechSynthesis.getVoices().filter((v) => v.localService))
    load()
    window.speechSynthesis.addEventListener('voiceschanged', load)
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', load)
      window.speechSynthesis.cancel()
    }
  }, [supported])

  const voice =
    voices.find((v) => v.voiceURI === voiceURI) ??
    voices.find((v) => v.default && v.lang.startsWith('en')) ??
    voices.find((v) => v.lang.startsWith('en')) ??
    voices[0]

  const stop = useCallback(() => {
    if (!supported) return
    window.speechSynthesis.cancel()
    setSpeaking(false)
  }, [supported])

  const speak = useCallback(
    (text: string) => {
      // No on-device voice means we'd fall back to a possibly online one: don't.
      if (!supported || !voice) return
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.voice = voice
      u.lang = voice.lang
      u.rate = rate
      u.onend = u.onerror = () => setSpeaking(false)
      setSpeaking(true)
      window.speechSynthesis.speak(u)
    },
    [supported, voice, rate],
  )

  return { supported: supported && voices.length > 0, voices, voice, speak, stop, speaking }
}

const METHOD_SPOKEN: Record<MatchMethod, string> = {
  barcode: 'by the barcode on the reply slip',
  printed_id: 'by the donor ID printed on the reply slip',
  name: 'by the payer name and ZIP code',
  none: '',
}

/** Spell out IDs so they are read as characters: "C 1 0 4 7 7 5". */
const spell = (id: string) => id.replace(/[-_]/g, ' ').split('').join(' ').replace(/\s+/g, ' ')

const dollars = (n: number | null) =>
  n == null ? 'amount unknown' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })

/** What "Read this check" says. Names are spoken only when the user has chosen to show them. */
export function checkSummary(c: Check, showNames: boolean) {
  const parts: string[] = []
  parts.push(`Check ${spell(c.scan_id.replace('SCAN-', ''))}, ${dollars(c.amount_to_record)}.`)
  if (c.amount_numeric != null && c.amount_written != null && c.amount_numeric !== c.amount_written) {
    parts.push(`Warning: the number box says ${dollars(c.amount_numeric)}, but the written amount says ${dollars(c.amount_written)}.`)
  }
  if (c.appeal_name) parts.push(`Appeal: ${c.appeal_name}.`)
  const conf = matchConfidence(c)
  if (c.match) {
    const who = showNames ? `${c.match.display_name}, donor ID ${spell(c.match.constituent_id)}` : `donor ID ${spell(c.match.constituent_id)}`
    parts.push(`Proposed donor: ${who}, matched ${METHOD_SPOKEN[c.method]}.`)
  } else {
    parts.push('No close match in the donor file. This may be a first-time donor.')
  }
  parts.push(`Match confidence: ${conf}.`)
  const why = c.claude?.reason ? [c.claude.reason] : c.reasons
  if (why.length) parts.push(`Why a person should look: ${why.join(' ')}`)
  if (c.notes.length) parts.push(`Follow-ups: ${c.notes.map((n) => n.label).join('. ')}.`)
  return parts.join(' ')
}
