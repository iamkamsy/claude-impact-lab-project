# Lovable sync, step 5: main's latest UI (check-in dashboard and camera scan), demo mode

Pinned to commit feb692af203c27347530ec23980d7521297721ff of iamkamsy/claude-impact-lab-project (main). Do not restyle or reword anything. Ignore everything about Vercel and Supabase: do NOT copy api/, server/, supabase/, vite.config.ts, package.json or tsconfig.node.json, and do not add @supabase/supabase-js or @anthropic-ai/sdk.

## 1. Make these 11 files byte-identical to the URLs

src/App.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/App.tsx
src/components/SettingsSheet.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/components/SettingsSheet.tsx
src/components/checks/CheckDetail.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/components/checks/CheckDetail.tsx
src/components/checks/ClaudePacket.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/components/checks/ClaudePacket.tsx
src/components/scan/ScanPage.tsx  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/components/scan/ScanPage.tsx
src/lib/askClaude.ts  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/lib/askClaude.ts
src/lib/data.ts  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/lib/data.ts
src/lib/scanFields.ts  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/lib/scanFields.ts
src/lib/speech.ts  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/lib/speech.ts
src/lib/types.ts  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/feb692af203c27347530ec23980d7521297721ff/frontend/src/lib/types.ts
src/lib/demoApi.ts  https://raw.githubusercontent.com/iamkamsy/claude-impact-lab-project/4f3dd73283a2a82590bbd172ce89973e171588b7/lovable/demoApi.ts

## 2. Packages

Add only one: zod (version ^4.6.7). scanFields.ts imports it. Add nothing else.

## 3. Turn on demo mode

This site has no backend, so the app's /api/* calls are answered inside the browser by demoApi.ts. In the app's client entry, before the first render, add: import { installDemoApi } from './lib/demoApi' and call installDemoApi(). Browser only, never on a server.

## 4. Keep

Keep public/data/checks_review.json and public/data/reports_review.json as they are. The demo mode reads checks_review.json. Do not delete them even though main removed them.

## 5. Afterwards

Confirm the build passes. Open the app and check: the dashboard loads without a sign-in screen, "Scan checks" opens the scan screen, and a "Demo mode · sample data · scans stay in this browser" badge shows at the bottom left. Tell me which files, if any, are not identical to their URL.
