import { useId, type ReactNode } from 'react'
import { SettingsIcon, Volume2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { useSettings, type TextSize, type Theme } from '@/lib/settings'
import type { useSpeech } from '@/lib/speech'

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId()
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Label htmlFor={id}>{label}</Label>
        {hint && <p id={`${id}-hint`} className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={hint ? `${id}-hint` : undefined} />
    </div>
  )
}

function Choice<T extends string>({ legend, value, options, onChange }: { legend: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const id = useId()
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <RadioGroup value={value} onValueChange={(v) => onChange(v as T)} className="flex flex-wrap gap-4">
        {options.map(([v, label]) => (
          <div key={v} className="flex items-center gap-2">
            <RadioGroupItem value={v} id={`${id}-${v}`} />
            <Label htmlFor={`${id}-${v}`} className="font-normal">{label}</Label>
          </div>
        ))}
      </RadioGroup>
    </fieldset>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4" aria-label={title}>
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </section>
  )
}

export function SettingsSheet({ speech }: { speech: ReturnType<typeof useSpeech> }) {
  const { settings: s, update, reset } = useSettings()
  const rateId = useId()
  const voiceId = useId()

  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="size-9 sm:h-8 sm:w-auto" aria-label="Settings and accessibility">
          <SettingsIcon /> <span className="hidden sm:inline">Settings</span>
        </Button>
      </SheetTrigger>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-sm">
        <SheetHeader>
          <SheetTitle>Settings and accessibility</SheetTitle>
          <SheetDescription>Saved in this browser. Changes apply right away.</SheetDescription>
        </SheetHeader>

        <div className="space-y-6 px-4 pb-6">
          <Section title="Display">
            <Choice<Theme> legend="Theme" value={s.theme} onChange={(theme) => update({ theme })}
              options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'Match my computer']]} />
            <Choice<TextSize> legend="Text size" value={s.textSize} onChange={(textSize) => update({ textSize })}
              options={[['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']]} />
            <Toggle label="High contrast" hint="Darker text, stronger borders and focus outlines."
              checked={s.highContrast} onChange={(highContrast) => update({ highContrast })} />
            <Toggle label="Reduce motion" hint="Turns off slide and fade animations."
              checked={s.reduceMotion} onChange={(reduceMotion) => update({ reduceMotion })} />
          </Section>

          <Separator />

          <Section title="Read aloud">
            {speech.supported ? (
              <>
                <p className="text-xs text-muted-foreground">
                  Uses voices installed on this computer, so check details are never sent online. Names are only read when "Show names" is on.
                </p>
                <Toggle label="Read each check when I select it"
                  checked={s.readAloudAuto} onChange={(readAloudAuto) => update({ readAloudAuto })} />
                <div className="grid gap-2">
                  <Label htmlFor={voiceId}>Voice</Label>
                  <Select value={speech.voice?.voiceURI ?? ''} onValueChange={(voice) => update({ voice })}>
                    <SelectTrigger id={voiceId} className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {speech.voices.map((v) => <SelectItem key={v.voiceURI} value={v.voiceURI}>{v.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={rateId}>Speed: {s.speechRate}×</Label>
                  <input id={rateId} type="range" min={0.5} max={2} step={0.25} value={s.speechRate}
                    onChange={(e) => update({ speechRate: Number(e.target.value) })} className="accent-primary" />
                </div>
                <Button variant="outline" size="sm" className="w-fit"
                  onClick={() => speech.speak('This is how checks will be read. Check 0 0 0 2, sixty dollars, high confidence.')}>
                  <Volume2Icon /> Test voice
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Read aloud needs an on-device voice, and this browser doesn't offer one. On Windows, add a voice in Settings → Time &amp; language → Speech.
              </p>
            )}
          </Section>

          <Separator />

          <Section title="Keyboard">
            <Toggle label="Single-key shortcuts" hint="J/K move, A approve, N new donor, S skip, R read aloud, U undo. Turn off if you use speech input or keys get pressed by accident."
              checked={s.shortcuts} onChange={(shortcuts) => update({ shortcuts })} />
            <p className="text-xs text-muted-foreground">
              Without shortcuts: Tab moves between controls, and the up and down arrow keys move through the check list.
            </p>
          </Section>

          <Separator />
          <Button variant="ghost" size="sm" onClick={reset}>Reset to defaults</Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
