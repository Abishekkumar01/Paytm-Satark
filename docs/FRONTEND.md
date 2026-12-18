# Front-end build plan (Next.js 15 App Router, React 19, Tailwind v4, TypeScript)

App: `bharosa/web`. Read `docs/SPEC.md` first (product, API, types, design system). Product name in the UI:
**Paytm Satark** (tagline "Aware. Assured. Always."). The assistant is **Meera**. Every page footer/settings carries
"Concept demo · synthetic data · not an official Paytm product". Use no Paytm logo; make our own wordmark (text +
a simple shield-eye mark drawn in SVG).

## Already in place (lead-owned; import, never edit, and ask the lead in your final reply if you need a change)

| File | What |
|---|---|
| `src/app/globals.css` | tokens as Tailwind colours: `bg, surface, surface-2, ink, ink-2, muted, line, brand, brand-deep, ok, warn, danger, violet`; `shadow-card`, `shadow-pop`; `.tnum`, `.paper`, `.scrollbar-none`, `.saathi-highlight` |
| `src/app/layout.tsx` | fonts (Plus Jakarta Sans + Noto Devanagari/Kannada), `<Providers>`, sonner `<Toaster>` |
| `src/lib/types.ts` | every API type (the SPEC §5 mirror) |
| `src/lib/api.ts` | `api.*` typed client (all routes), `ApiError {status, code, message, errorId, requestId}`, `subscribeEvents(user, cb)`, `API_BASE`, `VOICE_BRIDGE` |
| `src/lib/format.ts` | `cn`, `inr(n,{compact})` (Indian grouping), `fmtDate`, `fmtTime`, `timeAgo`, `dur(hours)` |
| `src/lib/i18n.ts` | `useT(dict)` + `Dict` type + `LANGS`. Each area keeps its OWN dict file (en required; hi, kn real translations) |
| `src/components/providers.tsx` | `useApp()` → `{user, lang, setLang, refreshUser, version, bump}`. Refetch your data when `version` changes |
| `src/components/saathi/saathi-provider.tsx` | `useSaathi()` → `{isOpen, open({voice?}), close(), ask(text)}` |
| `src/components/ui/primitives.tsx` | `Card(interactive)`, `Button(variant: primary/brand/soft/outline/ghost/danger/ok; size sm/md/lg/icon; loading)`, `Badge(tone, dot)`, `toneFor.txn/case/verdict`, `Skeleton`, `SectionTitle`, `CountUp`, `ErrorState(message, errorId, onRetry)`, `EmptyState`, `Segmented`, `Progress`, `Stagger`/`Item`, `Tilt` |
| `src/components/ui/sheet.tsx` | `Sheet({open,onOpenChange,title,description})`: a bottom sheet on phones, a dialog on desktop |
| `src/components/ui/trust-receipt.tsx` | `TrustReceiptView({receipt, defaultOpen})` |
| `public/fdx-voice.js`, `public/fdx-worklet.js` | the full-duplex browser client (`window.FDXVoice`) |

Libraries installed: `motion` (import from "motion/react"), `recharts`, `lucide-react`, `sonner`, `vaul`,
`@radix-ui/react-{dialog,tabs,tooltip,slider,switch}`, `clsx`, `tailwind-merge`, `class-variance-authority`.
Do NOT add new npm packages without saying so in your final reply. If you truly need one, run `npm install <pkg>` in
`bharosa/web` (never `npm audit fix`, never upgrade others).

## Cross-area rules

- **Error handling**: every fetch is in try/catch. On `ApiError` show `ErrorState` with `errorId`, or a sonner
  toast with `Error ID: …`. Never a blank screen; always skeletons while loading.
- **Deep links instead of global sheets.** Meera's `open_sheet` UiOps are turned into routes by the Meera agent:
  - afford → `/app/money?sheet=afford&amount=&purpose=`
  - scan → `/app/shield?text=`
  - goal → `/app/grow?tab=savings`
  - credit → `/app/grow?tab=credit&amount=&tenure=`
  - policy → `/app/grow?tab=insurance&product=&q=`
  - golden_hour → `/app/shield/golden-hour`
  - case → `/app/cases/<id>`

  Pages MUST honour these query params (open the sheet or tab and prefill). Use `useSearchParams` inside a
  `<Suspense>`.
- **Highlights.** Put `data-saathi-target="<name>"` on these elements: `safe-to-spend`, `rights-alert`,
  `today-earnings`, `pending-in`, `goal-card`, `scan-input`, `golden-hour-button`, `case-timeline`, `emi-verdict`.
- **Shared components between areas.** The file and props are fixed. The owner builds it; others import it:
  - Trust area: `components/trust/rights-clock.tsx` → `export function RightsClockCard({ rights, txn, compact }: { rights: RightsClock; txn?: Txn; compact?: boolean })`
  - Trust area: `components/trust/case-card.tsx` → `export function CaseCard({ c, href }: { c: Case; href?: string })`
  - Trust area: `components/trust/scan-result.tsx` → `export function ScanResultView({ result, text }: { result: ScanResult; text?: string })` (highlights flag spans in `text` when given)
  - Trust area: `components/trust/golden-hour-view.tsx` → `export function GoldenHourView({ gh, onChange }: { gh: GoldenHour; onChange?: (g: GoldenHour) => void })`
  - Trust area: `components/trust/case-timeline.tsx` → `export function CaseTimeline({ c }: { c: Case })`
  - Grow area: `components/grow/savings-fan.tsx` → `export function SavingsFan({ sim, target, saved }: { sim: SavingsSim; target: number; saved: number })`
  - Grow area: `components/grow/credit-result.tsx` → `export function CreditResultView({ result }: { result: CreditCheck })`
  - Grow area: `components/grow/policy-answer.tsx` → `export function PolicyAnswerView({ answer }: { answer: PolicyAnswer })`
  - Core area: `components/money/afford-result.tsx` → `export function AffordResultView({ result }: { result: AffordResult })`
  - Core area: `components/payments/txn-row.tsx` → `export function TxnRow({ txn, href }: { txn: Txn; href?: string })`
  - Meera area: `components/saathi/saathi-dock.tsx` → `export function SaathiDock()` (mounted ONCE by the customer shell: a right-hand panel on ≥1024px, and on phones a floating orb button that opens a full-height sheet)
  - Meera area: `components/saathi/voice-orb.tsx` → `export function VoiceOrb({ state, level, size }: { state: "off"|"connecting"|"listening"|"hearing"|"thinking"|"speaking"|"muted"|"error"; level?: number; size?: number })`. The home hero uses it as a decorative orb.
- If you import a component another area owns and it doesn't exist yet, still import it by the agreed path and
  props. The lead integrates at the end. Do NOT create or edit files outside your ownership.
- **Type-check**: run `npx tsc --noEmit` in `bharosa/web` and fix every error in YOUR files. Errors that are only
  "cannot find module" for another area's agreed file are expected. Do NOT run `next build` or `next dev`, and
  start no servers (the lead does the integrated build and the visual QA).
- Quality bar: this is judged on looks. Matte, spacious, Apple-Wallet-meets-CRED calm. Motion is purposeful
  (springs, staggered entrances, count-ups, shared-layout tabs), with no gratuitous glow. Responsive from 360px to
  1440px. Every interactive element is keyboard reachable and has an aria-label where it is icon-only. Indian number
  formatting everywhere. Recharts with custom tooltips, no gridline clutter, brand colours.

## Areas and ownership

| Agent | Owns (create only these) |
|---|---|
| **Core** | `src/app/page.tsx` (landing + 3-step onboarding: language, meet Lakshmi, consent → `/app`), `src/app/app/layout.tsx` (customer shell: desktop left rail + content + `<SaathiDock/>`; phone bottom nav with a centre Meera button; WS `subscribeEvents` → toast + `bump()`), `src/app/app/page.tsx` (Home), `src/app/app/money/**`, `src/app/app/payments/**`, `src/app/app/me/**`, `src/components/shell/**`, `src/components/home/**`, `src/components/money/**`, `src/components/payments/**`, `src/components/brand/**` |
| **Trust** | `src/app/app/shield/**` (Scam X-Ray + Golden Hour), `src/app/app/cases/**`, `src/components/trust/**` |
| **Grow** | `src/app/app/grow/**` (tabs Savings / Credit / Insurance), `src/components/grow/**` |
| **Meera** | `src/components/saathi/**` (replace the provider stub, keeping its API), `src/app/app/saathi/**` (optional full-screen route) |
| **Console** | `src/app/console/**` (its own desktop shell), `src/components/console/**` |
