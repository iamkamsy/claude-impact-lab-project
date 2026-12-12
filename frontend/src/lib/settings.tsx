import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

export type Theme = 'light' | 'dark' | 'system'
export type TextSize = 'normal' | 'large' | 'larger'

export interface Settings {
  theme: Theme
  textSize: TextSize
  highContrast: boolean
  reduceMotion: boolean
  /** WCAG 2.1.4: single-character shortcuts must be possible to turn off. */
  shortcuts: boolean
  readAloudAuto: boolean
  speechRate: number
  /** voiceURI of an on-device voice, or '' for the default. */
  voice: string
}

const KEY = 'mcfb-settings-v1'

const prefers = (q: string) => typeof window !== 'undefined' && window.matchMedia?.(q).matches

const DEFAULTS: Settings = {
  theme: 'system',
  textSize: 'normal',
  highContrast: !!prefers('(prefers-contrast: more)'),
  reduceMotion: !!prefers('(prefers-reduced-motion: reduce)'),
  shortcuts: true,
  readAloudAuto: false,
  speechRate: 1,
  voice: '',
}

const FONT_SIZE: Record<TextSize, string> = { normal: '100%', large: '112.5%', larger: '125%' }

type Ctx = { settings: Settings; update: (patch: Partial<Settings>) => void; reset: () => void; isDark: boolean }
const SettingsContext = createContext<Ctx | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => {
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
    } catch {
      return DEFAULTS
    }
  })
  const [systemDark, setSystemDark] = useState(() => !!prefers('(prefers-color-scheme: dark)'))

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && systemDark)

  // Apply to <html> so every component, including portals, picks it up.
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(settings))
    const root = document.documentElement
    root.classList.toggle('dark', isDark)
    root.classList.toggle('hc', settings.highContrast)
    root.classList.toggle('reduce-motion', settings.reduceMotion)
    root.style.fontSize = FONT_SIZE[settings.textSize]
  }, [settings, isDark])

  const value: Ctx = {
    settings,
    isDark,
    update: (patch) => setSettings((s) => ({ ...s, ...patch })),
    reset: () => setSettings(DEFAULTS),
  }
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error('useSettings must be used inside SettingsProvider')
  return ctx
}

/** True when a keystroke should be left alone: typing in a field, or a modifier is held. */
export function isTypingTarget(e: KeyboardEvent) {
  const t = e.target as HTMLElement
  return e.ctrlKey || e.metaKey || e.altKey || !!t.closest('input, textarea, select, [contenteditable], [role="dialog"]')
}
