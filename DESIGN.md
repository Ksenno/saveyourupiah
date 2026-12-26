# DESIGN.md: Visual Direction & Design System

**Project:** `saveyourupiah` (Snap-to-Track Finance & Goal Manager)  
**Source of Truth:** Aligned with [PLAN_AWAL.md](./PLAN_AWAL.md)  
**Language:** Full English UI Copy  
**Visual Reference:** Versi A: Dark Forest Editorial (inspired by Lando Norris LN4 & Yellow Ball flat color-blocking)  
**Antislop Design Read:**  
> Reading this as: Social finance & shared-goal mobile app for young friend circles, in a bold flat Dark Forest editorial color-block style with Lemon Lime focal accents and Sky Blue status tags, dial **ENERGY 3 / RHYTHM 2 / MOTION 3 (targeted)** (expressive spring physics, odometer totals, and tactile haptics reserved for key moments while keeping lists and forms calm).

---

## 1. Visual Identity & Core Principles

1. **Flat Color-Blocking, Zero Gradients:** No blurry AI-style gradients, no neon glows, no multi-layer glassmorphism. Hierarchy is built strictly through solid matte surface contrast (`#111A14` canvas vs `#203627` / `#18281D` cards vs `#E8FF40` focal block) and crisp hairline borders (`#2D4836`).
2. **Dark Forest First:** Designed for social hangouts, cafes, and evening bill splitting. Deep Forest Obsidian (`#111A14`) and matte Dark Green (`#203627`) keep Rupiah numbers sharp, calm, and unmistakable without feeling like generic black-and-cyan SaaS templates.
3. **High-Energy Editorial Identity:** Lemon Lime (`#E8FF40`) gives `saveyourupiah` an immediately recognizable personality built for young friend circles rather than stiff corporate banking. Sky Blue (`#9DC4D5`) cools the palette for secondary statuses and mode tags.
4. **Honest & Minimal Social UI:** Zero decorative emojis in UI copy, zero fabricated marketing numbers, zero generic AI portrait avatars. Participants are represented by clean circular initial avatars (`AR`, `BD`, `SR`, `DT`).

---

## 2. Color Tokens

### 2.1. Dark Forest Mode (Versi A, MVP Primary)

| Token | Hex | RGB | Role | Verified Contrast (WCAG) |
| :--- | :--- | :--- | :--- | :--- |
| `bg.canvas` | `#111A14` | `17, 26, 20` | Root screen canvas (Deep Forest Obsidian) | Base surface |
| `bg.surface` | `#203627` | `32, 54, 39` | Primary matte cards (Dark Green) | Base elevated card |
| `bg.surfaceSecondary` | `#18281D` | `24, 40, 29` | Secondary list rows, payment boxes (Deep Pine) | Base recessed card |
| `bg.tabBar` | `#0D140F` | `13, 20, 15` | Bottom tab bar surface | Base chrome |
| `border.subtle` | `#2D4836` | `45, 72, 54` | Hairline `1px` card borders & dividers | Structural divider |
| `accent.lime` | `#E8FF40` | `232, 255, 64` | Focal accent (Lemon Lime) | Always paired with dark ink |
| `accent.sky` | `#9DC4D5` | `157, 196, 213` | Secondary status & mode tags (Sky Blue) | `9.55:1` on `#111A14` / `6.98:1` on `#203627` |
| `text.primary` | `#EFEFEF` | `239, 239, 239` | Headings, Rupiah totals, body copy (Anti-Flash White) | `15.46:1` on `#111A14` / `11.28:1` on `#203627` |
| `text.secondary` | `#9FB0A4` | `159, 176, 164` | Subtitles, timestamps, metadata (Muted Sage) | `7.80:1` on `#111A14` / `5.70:1` on `#203627` |
| `text.onLime` | `#111A14` | `17, 26, 20` | Primary text & icons on `#E8FF40` | `15.92:1` (AAA) |
| `text.onLimeMuted` | `#203627` | `32, 54, 39` | Secondary text & labels on `#E8FF40` | `11.62:1` (AAA) |
| `text.onSky` | `#111A14` | `17, 26, 20` | Text & icons on solid `#9DC4D5` pills | `9.55:1` (AAA) |
| `text.onWhite` | `#111A14` | `17, 26, 20` | Text & icons on `#EFEFEF` secondary CTAs | `15.46:1` (AAA) |
| `status.error` | `#F87171` | `248, 113, 113` | Validation errors, rejected proof, OCR failures | `6.42:1` on `#111A14` / `4.69:1` on `#203627` |

**No Gradient Policy:** Do NOT add linear, radial, or mesh gradients to app backgrounds, cards, buttons, or headers. All surfaces use flat solid fills from the table above. *Approved single-element exception (owner override, R-01/R-13/R-37):* the Bottom Tab Bar active spotlight uses a soft radial SVG light wash (`#E8FF40`, `20% -> 0%` opacity with a tight core) radiating beneath the top indicator strip strictly to highlight the active tab destination.

### 2.2. Light Editorial Tokens (Versi B, Documented for Future Toggle)

Using the exact same 4-color world for a future optional Light Mode:

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `bg.canvas` | `#EFEFEF` | Anti-Flash White canvas |
| `bg.surface` | `#FFFFFF` | Elevated white cards |
| `bg.focal` | `#203627` | Dark Green hero block |
| `text.primary` | `#203627` | Primary text (`11.28:1` on `#EFEFEF`) |
| `text.strong` | `#111A14` | Headings & totals (`15.46:1` on `#EFEFEF`) |
| `accent.lime` | `#E8FF40` | Focal CTA/badge (still paired with `#111A14` / `#203627` ink only) |
| `accent.sky` | `#9DC4D5` | Secondary status pill (paired with `#111A14` ink) |

---

## 3. Mandatory Color Rules (2 Aturan Wajib)

These two rules are **hard constraints** for all UI design, components, NativeWind/Tailwind classes, and `@vercel/og` bill cards. Any screen violating either rule fails review.

### Rule 1: Lemon Lime (`#E8FF40`) Contrast Lock
- **NEVER** place white (`#FFFFFF`), Anti-Flash White (`#EFEFEF`), Muted Sage (`#9FB0A4`), or Sky Blue (`#9DC4D5`) text or icons on top of a Lemon Lime (`#E8FF40`) background.
  - `#EFEFEF` on `#E8FF40` is **`1.03:1`** (unreadable, hard FAIL).
  - `#FFFFFF` on `#E8FF40` is **`1.12:1`** (unreadable, hard FAIL).
- **ALWAYS** pair `#E8FF40` backgrounds with dark forest ink:
  - Primary text/icons: `#111A14` (**`15.92:1`**, WCAG AAA).
  - Secondary labels/subtitles: `#203627` (**`11.62:1`**, WCAG AAA).
- Dark buttons placed inside a Lemon Lime card (e.g., `View Bill`, `Copy Invite Link`) use solid `#203627` fill with `#EFEFEF` text (**`11.28:1`**).

### Rule 2: Color Dosage Cap (Do Not Make Everything Glow)
- **Lemon Lime (`#E8FF40`) cap:** Restrict solid `#E8FF40` **filled surfaces** to a maximum of **1 to 2 primary focal/action elements per screen** (e.g., the center `[Scan]` FAB, the single main CTA button, or the single focal hero card). Supporting cards, list rows, and inputs MUST remain matte `#203627` or `#18281D`.
  - Small state micro-cues (such as an active bottom-tab icon, active participant chip, or a single goal progress bar fill) may use `#E8FF40` sparingly, never on every row or card simultaneously.
  - Use solid `#EFEFEF` (with `#111A14` text) as the alternative primary button when `#E8FF40` is already spent on a competing action on the same screen (e.g., `Upload Transfer Proof` on Treasurer Mode or `Save PNG Card` next to `Share to WhatsApp`).
- **Sky Blue (`#9DC4D5`) restraint:** Reserve `#9DC4D5` exclusively for calm secondary statuses, mode tags, and utility actions (`Treasurer Mode`, `Self-Managed`, `3/4 Paid`, `Default`, `Copy`, `4-Week Group Streak`, `Read-Only • No Login Needed`). Never use `#9DC4D5` as a large full-width card background.

### Per-Screen Dosage Map (Reference from Approved Mockups)

| Screen | `#E8FF40` Primary Focal Slots (Max 1-2 Filled Blocks) | `#9DC4D5` Secondary Status / Utility Tags |
| :--- | :--- | :--- |
| **01 Home Dashboard** | 1) `Pending to Collect` hero card, 2) Center `[Scan]` navbar trigger | `Treasurer Mode`, `1 proof to confirm`, `3/4 Paid` |
| **02 Snap-to-Split** | 1) `Generate Shareable Bill` sticky CTA, 2) Active `Proportional Tax` toggle (micro-chip: selected `AR`) | `Edit`, `+ Guest`, `Split 2 ways`, `Split 4 ways` |
| **03 Shareable Bill Card** | 1) Bill Card header block (`Kopi Senja`), 2) `Share to WhatsApp` CTA (`Save PNG Card` uses `#EFEFEF`) | `Read-Only • No Login Needed`, `Copy` button |
| **04 Shared Goals (Treasurer)** | 1) `Confirm Transfer` action (`Upload Transfer Proof` uses `#EFEFEF`; micro-accent: progress bar fill) | `Treasurer Mode`, `Copy`, `Confirmed` |
| **04 Shared Goals (Self-Managed)** | 1) `Log Personal Deposit` CTA (micro-accent: Sari's `100%` bar & `On Track`) | `Self-Managed`, `4-Week Group Streak`, Dito/Ardi bars |
| **05 Friends & Profile** | Friends: 1) `Scan to Add Friend` QR card, 2) Center `[Scan]` trigger. Profile: 1) Center `[Scan]` trigger (micro-accent: `AR` avatar) | Profile: `Default` payout badge |

---

## 4. Typography

- **Primary Typeface:** `Helvetica Neue` (iOS native)
- **Cross-Platform Stack (Android & Web):** `'Helvetica Neue', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif`
- **Weights:** Regular (`400`), Medium (`500`), Semibold (`600`), Bold (`700` reserved strictly for hero Rupiah totals and titles). Avoid decorative monospace headings.
- **Currency Formatting:** All Rupiah figures (`Rp 284.500`) MUST use `font-variant-numeric: tabular-nums` so vertical columns of prices align cleanly.

| Role | Size / Line Height | Weight | Tracking | Usage |
| :--- | :--- | :--- | :--- | :--- |
| `display.total` | `32px / 38px` | `700` (Bold) | `-0.02em` | Hero Pending Total, Grand Total, or Goal Balance (`Rp 4.200.000`) |
| `heading.screen` | `28px / 34px` | `600` (Semibold) | `-0.02em` | Top screen titles (`Home`, `Friends`, `Profile`) |
| `heading.section` | `18px / 24px` | `500` (Medium) | `-0.01em` | Section headers (`Active Shared Goals`, `Receipt Items`) |
| `body.primary` | `15px / 22px` | `500` (Medium) | `0` | Item names, member names, button labels |
| `body.secondary` | `13px / 18px` | `400` (Regular) | `0` | Timestamps, tax breakdown, helper subtitles |
| `label.meta` | `11px / 14px` | `600` (Semibold) | `0.03em` | Status tags (`Treasurer Mode`, `Self-Managed`), tab labels |

---

## 5. Layout, Spacing & Border Radius

### 5.1. Spacing Scale (4px Base)
- Screen horizontal padding: `20px`
- Section vertical gap: `24px` (structural breathing room between distinct groups)
- Card internal padding: `20px` (hero cards), `16px` (standard matte cards)
- List row gap: `10px`
- Minimum touch target (R-03): `44px x 44px` on all interactive icons, chips, and buttons.

### 5.2. Radius Hierarchy (R-11)
- `20px`: Focal hero cards, shareable bill card container, modal sheets
- `14px`: Standard matte cards (`#203627` / `#18281D`), goal cards, receipt item groups, full-width CTAs
- `10px`: Form inputs, bank account copy boxes, segmented control container
- `999px` (Pill): Exclusively for participant chips, compact status tags, inline buttons (`View Bill`, `Copy`, `Confirm Transfer`), and circular icon/FAB triggers

---

## 6. Navigation & Core Component Specs

### 6.1. Bottom Tab Bar (4 Tabs + Center Scan Trigger)
- Height: `64px` + safe-area inset bottom.
- Surface: Solid `#0D140F` with `1px solid #203627` top border (zero glass blur), plus a single sliding recessed `#E8FF40` top indicator strip (`32x3px`) casting a soft radial SVG light wash onto the active icon.
- Destinations (1:1 with `PLAN_AWAL.md`, zero dead links):
  1. `Home` (Pending settlements summary, active shared goals preview, recent split bills)
  2. `Goals` (Shared Goals list: Mode A & Mode B)
  3. `[Scan]` (Center circular `52px` Lemon Lime `#E8FF40` button with Deep Forest `#111A14` viewfinder/scan icon; opens the Scan hub: default Snap-to-Split receipt scan, plus quick switch to Scan Friend QR or Scan Transfer Proof)
  4. `Friends` (Circle list, QR Code, Invite Link)
  5. `Profile` (Account, Saved Bank/QRIS Payout Info, Settings)

### 6.2. Reusable Component Rules
- **Focal Hero Card:** Solid flat `#E8FF40` (with `#111A14` / `#203627` ink per Rule 1) OR solid matte `#203627` (with `#EFEFEF` ink), `20px` radius, `20px` padding. Max 1 Lemon Lime hero card per screen.
- **Matte Content Card:** `#203627` or `#18281D` fill, `1px solid #2D4836` hairline border, `14px` radius. Avoid nested bordered boxes inside cards; group internal rows with typography and hairline dividers.
- **Primary Action Button:** Solid `#E8FF40` with `#111A14` semibold text (`48px` height), subject to Rule 2 dosage cap.
- **Alternative / Secondary Action Button:** Solid `#EFEFEF` with `#111A14` semibold text (high-contrast companion CTA), or solid `#203627` with `#EFEFEF` text (inside `#E8FF40` cards or quiet actions).
- **Utility / Status Pill:** Solid `#9DC4D5` with `#111A14` text (`Treasurer Mode`, `Default`, `Copy`), or dark `#111A14` with `#9DC4D5` text (`Self-Managed`).
- **Initial Avatar:** `36px` (list) or `40px` (participant strip) circle, `#111A14` fill with `1px solid #2D4836` border and `#EFEFEF` medium initials (`AR`, `BD`, `SR`). Selected participant state uses `#E8FF40` fill with `#111A14` bold initials (per Rule 1).

---

## 7. Mandatory UI States (R-27)

Every data-driven screen in the MVP must implement all three states with clear cause and next action:

| Module | Empty State | Loading State | Error State |
| :--- | :--- | :--- | :--- |
| **Home / Recent Splits** | `No split bills yet. Tap Scan below to split your first receipt.` + `#E8FF40` `Scan Receipt` button | Flat matte `#203627` skeleton placeholders matching exact row heights | `Could not load recent bills. Check your connection and try again.` + `Retry` button |
| **Snap-to-Split (OCR)** | Manual entry fallback (`Add Item Manually`) if user skips camera | Step-labeled progress: `Compressing receipt image...` -> `Extracting items & totals...` | `Receipt was too blurry to read. Retake photo or enter items manually.` + `Retake` / `Manual Entry` |
| **Shared Goals (Patungan)** | `No shared goals yet. Start a Treasurer pot or a self-managed group goal.` + `Create Shared Goal` button | Skeleton cards for goal title, progress bar, and member rows | `Unable to sync goal progress.` + `Retry Sync` button |
| **Friends / Circle** | `Your circle is empty. Share your QR code or add a friend by username.` + `Show My QR` button | Compact row skeletons | `Could not reach directory. Pull to refresh.` |

---

## 8. Antislop Compliance Summary

- **Dials:** `ENERGY 3` (bold flat `#E8FF40` focal contrast) / `RHYTHM 2` (calm matte `#203627` & `#18281D` lists broken by one focal hero block) / `MOTION 3 (targeted)` (expressive Reanimated spring physics, odometer totals, sliding segmented controls, and one-shot celebration/stamp feedback on key moments while keeping lists and forms calm; every animation honors `useReducedMotion()` with zero endless pulsing loops).
- **No Gradients / No Glows (R-01, R-13):** Pure flat color-blocking derived from the approved Lando Norris (LN4) / Yellow Ball palette.
- **Contrast Verified (R-25):** All ratios in Section 2 & Rule 1 are mathematically calculated against WCAG 2.1 luminance formula.
- **No Em Dashes (R-02):** All UI copy uses commas, periods, colons, or middle dots (`•`).
- **No Decorative Emojis (R-04):** Clean functional icons and typography only.
- **No Fabricated Claims or Stats (R-17, R-36, R-38):** All sample Rupiah values in design mockups are realistic usage scenarios, never fake app-wide marketing claims.
