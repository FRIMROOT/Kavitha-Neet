# Kavitha NEET AI — UI Design System

## 1. Brand Colour Palette
- **Deep Lavender:** `#4B2E83`
- **Royal Purple:** `#6C44D9`
- **Vibrant Lavender:** `#9671F6`
- **Soft Lavender:** `#BCA6FF`
- **Pastel Lavender:** `#DDD0FF`
- **Lavender White:** `#F5F2FF`

### Light Mode Tokens
- Main background: `#F5F2FF` | Card: `#FFFFFF` | Primary: `#6C44D9` | Secondary: `#DDD0FF`
- Primary text: `#25183E` | Muted text: `#706481` | Border: `#E5DCFA`
- Success: `#16A34A` | Error: `#DC2626` | Warning: `#D97706`

### Dark Mode Tokens
- Main background: `#100D20` | Card: `#211A38` | Primary accent: `#9671F6` | Secondary surface: `#39275E`
- Primary text: `#F5F2FF` | Muted text: `#BCAFCF` | Border: `#35294F`
- Success: `#4ADE80` | Error: `#F87171` | Warning: `#FBBF24`

## 2. Typography
- **Headings:** Plus Jakarta Sans
- **Body:** Inter
- **Question Paper:** Noto Serif
- **Timers & Numeric Counters:** JetBrains Mono (`tabular-nums`)

## 3. Spatial & Surface Rules
- Cards: `20px–28px` border radius, subtle gradient border (`1px`), soft elevation.
- Buttons: `12px–16px` border radius. Modals: `24px` radius.
- Glassmorphism (`backdrop-blur: 16–24px`) reserved for Login, OMR Upload, and AI Teacher surfaces.
- **Distraction-Free Exam Paper:** High-contrast clean surface without aurora gradients or decorative animations inside the 180-question exam booklet.
- Respects `prefers-reduced-motion` and prevents theme flash via `next-themes` SSR script.
