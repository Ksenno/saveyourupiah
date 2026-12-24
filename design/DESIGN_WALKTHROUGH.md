# Design Walkthrough: 5-Screen UI Mockups (Versi A: Dark Forest Editorial)

## Visual Direction Summary

Redesigned all 5 MVP screens for **saveyourupiah** using the **Versi A: Dark Forest Editorial** color world inspired by Lando Norris (LN4) and Yellow Ball, eliminating all blurry AI-style gradients in favor of bold, flat matte color-blocking:

- **Canvas:** Deep Forest Obsidian (`#111A14`)
- **Primary Cards:** Matte Dark Green (`#203627`) & Deep Pine (`#18281D`)
- **Primary Accent:** Lemon Lime (`#E8FF40`) paired with `#111A14` / `#203627` dark ink
- **Primary Text:** Anti-Flash White (`#EFEFEF`)
- **Secondary Status Accent:** Sky Blue (`#9DC4D5`)
- **Typography:** Clean Helvetica Neue neo-grotesque with tabular Rupiah alignment

> [!IMPORTANT]
> **Completed:** [DESIGN.md](../DESIGN.md) is fully updated to the **Versi A: Dark Forest Editorial** color world and locks in the **2 Aturan Wajib** (Lemon Lime `#E8FF40` contrast lock & color dosage caps with a per-screen dosage map and verified WCAG 2.1 contrast ratios).

---

## Saved Workspace Mockups

All 5 images are saved in `design/mockups/`:
- [01-home-dashboard.jpg](./mockups/01-home-dashboard.jpg)
- [02-snap-to-split-assign.jpg](./mockups/02-snap-to-split-assign.jpg)
- [03-shareable-bill-card.jpg](./mockups/03-shareable-bill-card.jpg)
- [04-shared-goals-detail.jpg](./mockups/04-shared-goals-detail.jpg)
- [05-friends-qr-profile.jpg](./mockups/05-friends-qr-profile.jpg)

---

## Visual Mockup Showcase

### 1. Home Dashboard
- Flat matte `#E8FF40` **Pending to Collect** focal card (`Rp 140.250 • From 2 friends • Kopi Senja` with dark `#203627` `View Bill` pill). No redundant Snap & Split widget.
- **Active Shared Goals** showing both `Bali Trip 2026` (`Treasurer Mode` in `#9DC4D5` Sky Blue, `1 proof to confirm`) and `Concert Tickets` (`Self-Managed`, `4-Week Streak`).
- **Recent Split Bills** (`Kopi Senja`, `Ramen Night`) + bottom tab bar with center `#E8FF40` `[Scan]` button.

![Home Dashboard Dark Forest Mockup](./mockups/01-home-dashboard.jpg)

---

### 2. Snap-to-Split: Receipt Review & Item Assignment
- Solid matte `#203627` `Grand Total` card (`Rp 284.500`) with flat `#E8FF40` `Proportional Tax` vs `Equal Split` toggle.
- Friend + Guest participant strip (`AR`, `BD`, `SR • Guest`, `DT • Guest`, `+ Guest`), itemized receipt rows (`Split 2 ways`, `Split 4 ways`), PB1/Service/Discount bar, and `#E8FF40` `Generate Shareable Bill` CTA.

![Snap-to-Split Dark Forest Mockup](./mockups/02-snap-to-split-assign.jpg)

---

### 3. Shareable Bill Card & Public Web Link (`/bill/[token]`)
- Zero-login public read-only view (`app.domain/bill/k9x2m • Read-Only • No Login Needed`).
- Bold flat `#E8FF40` bill card header (`Kopi Senja • Rp 284.500`), matte `#203627` per-person Rupiah breakdown (`86.250 + 74.750 + 69.500 + 54.000 = 284.500`), Host BCA + QRIS box (`Copy` in `#9DC4D5`), and `Share to WhatsApp` / `Save PNG Card` actions.

![Shareable Bill Card Dark Forest Mockup](./mockups/03-shareable-bill-card.jpg)

---

### 4. Shared Goals Detail (Mode A: Treasurer & Mode B: Self-Managed)
- **Left (`Treasurer Mode`):** `Bali Trip 2026` (`Rp 4.200.000 / Rp 6.000.000`), `Treasurer Payout Account` (`Bank Jago Pocket • Bendahara: Ardi`), pending transfer row with `#E8FF40` `Confirm Transfer`, and `#EFEFEF` `Upload Transfer Proof` CTA.
- **Right (`Self-Managed`):** `Concert Tickets` (`Personal Vaults`), `#9DC4D5` `4-Week Group Streak`, per-member progress bars, and `#E8FF40` `Log Personal Deposit` CTA.

![Shared Goals Detail Dark Forest Mockup](./mockups/04-shared-goals-detail.jpg)

---

### 5. Friends QR & Profile
- **Left (`Friends`):** Flat `#E8FF40` QR card (`Scan to Add Friend • @ardi.s • Copy Invite Link`), `Your Circle (4)` initial avatar rows, bottom nav with center `#E8FF40` `[Scan]`.
- **Right (`Profile`):** User header (`AR` in `#E8FF40`, `Ardi Saputra • Google Connected`), `Saved Payout Info` (`Bank BCA` with `#9DC4D5` `Default` tag, `Personal QRIS`), and `Account` settings.

![Friends and Profile Dark Forest Mockup](./mockups/05-friends-qr-profile.jpg)

---

## Antislop Delivery Gate Report (Mode: DURING)

**Design Read:**
> Reading this as: Social finance & shared-goal mobile app for young friend circles, in a bold flat Dark Forest editorial color-block style inspired by Lando Norris (LN4) and Yellow Ball (`#111A14`, `#203627`, `#E8FF40`, `#EFEFEF`, `#9DC4D5`), dial **ENERGY 3 / RHYTHM 2 / MOTION 1**.

### Block 1: Hard Gate (Absolute)
- **R-02 (No Em Dash):** PASS. Zero em dashes across all 5 screens and documentation.
- **R-03 (Mobile Layout):** PASS. Zero clipping, zero overflow, comfortable spacing and touch targets across all 5 mobile frames.
- **R-17 / R-18 / R-36 / R-38 (Real/Honest Data):** PASS. No fabricated marketing stats, testimonials, or fake AI faces; clean initial avatars and exact deterministic Rupiah totals (`284.500`).
- **R-23 (Assets & Placeholders):** PASS. Every screen uses confirmed headers (`Home`, `Friends`, `Profile`, bill/goal titles) with zero invented logo.
- **R-24 (Navigation):** PASS. `Home | Goals | [Scan] | Friends | Profile` maps 1:1 to `PLAN_AWAL.md` MVP features; redundant Snap & Split widget removed from Home.
- **R-25 (Color Contrast):** PASS. Every `#E8FF40` Lemon Lime surface carries dark `#111A14` (`15.92:1`) or `#203627` (`11.62:1`) text; `#111A14` / `#203627` dark surfaces carry `#EFEFEF` (`15.46:1` / `11.28:1`) and `#9DC4D5` (`9.55:1` / `6.98:1`) text.
- **R-26 (Interactive Elements):** PASS (Static Mockup Scope). Every visible control maps to a real MVP workflow in `PLAN_AWAL.md`.
- **R-27 (UI States):** PASS. Empty, Loading, and Error states with cause + next action are documented in `DESIGN.md` Section 7 using the Dark Forest matte tokens.
- **R-28 / R-32 / R-33 / R-34 / R-39 / R-40:** PASS (applicable static mockup rules satisfied; native/web implementation constraints carried into `DESIGN.md`).
- **R-35 (Verify Before Deliver):** PASS (Static Mockup Verification). All 5 generated images were visually inspected for spelling, Rupiah accuracy, flat surface fidelity, and contrast.
- **R-37 (Design Direction Required):** PASS. Built directly from the user's uploaded Yellow Ball / Lando Norris reference and explicit Versi A selection.

### Block 2: Purpose-Gate
- **R-01 / R-13 (Color, Gradient & Glow):** PASS. Zero gradients and zero decorative glows; flat matte color-blocking gives unmistakable brand identity.
- **R-04 / R-06 / R-07 / R-08 / R-09 / R-10 / R-12 / R-14 / R-19 / R-22:** PASS. Zero emojis, clean Helvetica Neue typography, no background grids, no decorative arrows, no AI capsule buzzwords, no glassmorphism, no floating shadows, no generic illustrations.

### Block 3: Liveliness
- **Dials Declared & Matched:** PASS (`ENERGY 3 / RHYTHM 2 / MOTION 1`). High-contrast `#E8FF40` editorial blocks deliver genuine Energy 3 boldness without clutter.
- **One Focal Point Per Screen / Whitespace / One Deliberate Accent / Identity Motif:** PASS.

### Block 4: Craftsmanship & Quality Locks + UI Skill Checklist
- **C-1 to C-5, R-05, R-11, R-15, R-16, R-20, R-21, R-29, R-30, R-31:** PASS. Swapping the logo leaves an immediately recognizable Dark Forest + Lemon Lime + Sky Blue brand identity; active palette is strictly 4 colors + dark neutral canvas.
