# Lovable sync, step 4: match the repo's main branch UI (plus the Excel button)

Pinned to commit e15f8c13b6666b46b4290e950cbf1a443439e7a5 of iamkamsy/claude-impact-lab-project. Do not restyle or reword anything, and add no packages (if a file needs one, tell me which).

## 1. Make these 16 files byte-identical to the URLs

public/data/checks_review.json  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/public/data/checks_review.json
public/favicon.svg  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/public/favicon.svg
src/App.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/App.tsx
src/index.css  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/index.css
src/lib/data.ts  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/lib/data.ts
src/lib/settings.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/lib/settings.tsx
src/lib/speech.ts  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/lib/speech.ts
src/lib/xlsx.ts  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/lib/xlsx.ts
src/components/SettingsSheet.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/components/SettingsSheet.tsx
src/components/checks/CheckDetail.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/components/checks/CheckDetail.tsx
src/components/checks/CheckList.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/components/checks/CheckList.tsx
src/components/checks/ClaudePacket.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/components/checks/ClaudePacket.tsx
src/components/ui/label.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/components/ui/label.tsx
src/components/ui/radio-group.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/components/ui/radio-group.tsx
src/components/ui/sheet.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/components/ui/sheet.tsx
src/components/ui/switch.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/e15f8c13b6666b46b4290e950cbf1a443439e7a5/frontend/src/components/ui/switch.tsx

## 2. Delete

src/lib/askClaude.ts (the repo's main branch does not have it).

## 3. Apply these two changes by hand, keeping this project's own setup files

- src/main.tsx: import { SettingsProvider } from './lib/settings' and wrap <App /> in <SettingsProvider>...</SettingsProvider> inside <StrictMode>.
- index.html: inside <head>, add these two tags after the viewport meta tag:
  <meta name="description" content="Match mailed checks to donor IDs on this computer, let Claude double-check without seeing donor names, and approve before anything goes into Raiser's Edge. Sample data only." />
  <meta name="theme-color" content="#047857" />

## 4. Afterwards

Confirm the build passes, and tell me which files, if any, are not identical to their URL.
