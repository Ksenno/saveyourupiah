# BackendFeature.md — Brief Fitur & Spesifikasi Kebutuhan Backend `saveyourupiah`

> **Tujuan Dokumen:** Dokumen ini adalah ringkasan menyeluruh mengenai produk, status aplikasi saat ini, seluruh fitur MVP, stack yang sudah terkunci, dan kebutuhan keamanan **saveyourupiah**. Gunakan dokumen ini sebagai input untuk menghasilkan **PRD Sistem Backend yang terstruktur, detail, dan aman** (siap dieksekusi di Supabase Cloud + Vercel).

---

## 1. Identitas & Visi Aplikasi

* **Nama Aplikasi:** `saveyourupiah` (*Snap-to-Track Finance & Goal Manager*)
* **Target Platform:** Android, iOS, dan Web publik ringan (single codebase)
* **Bundle ID / Package Name:** `com.saveyourupiah.app`
* **Deep Link Scheme:** `saveyourupiah://`
* **Bahasa UI Aplikasi:** Full English UI Copy (mata uang: Indonesian Rupiah / `Rp`, integer/bigint)
* **Masalah yang Diselesaikan:** Pencatatan keuangan sosial yang praktis & bebas ribet untuk lingkaran pertemanan — dimulai dari membagi tagihan nongkrong (*Snap-to-Split*) dan menabung/patungan bersama (*Shared Goals*).

### Prinsip Arsitektur Wajib (Non-Negotiable)

1. **Non-Custodial (Bukan Dompet Digital):** Aplikasi **tidak menyimpan, menampung, atau memproses transfer uang asli** (agar tidak memerlukan izin PJP Bank Indonesia). Backend hanya bertindak sebagai buku kas pintar, pencatat bukti transfer, dan pelacak progres *real-time*.
2. **Zero-Friction untuk Pengguna Baru:**
   * Teman yang ikut *split bill* **tidak wajib** membuat akun atau *add friend* (didukung sebagai *guest participant*).
   * Teman yang membuka tautan tagihan `/bill/[token]` **tidak wajib login** (*public read-only*).
3. **Pemisahan Tegas AI vs Logika Matematika:** AI (`Gemini Flash Vision`) **hanya** digunakan untuk ekstraksi foto struk menjadi JSON terstruktur. Seluruh perhitungan pembagian item, pajak, *service charge*, diskon, dan pembulatan Rupiah **100% dikerjakan oleh kode program deterministik** (`calculateSplitBill`), bukan AI.
4. **MVP First (Anti-Rush):** Fokus penuh pada fondasi & fitur MVP v1.0; fitur Fase 2–3 (AI Persona/Roast, Share Sheet OS, animasi lanjutan) **di luar cakupan** PRD ini.

---

## 2. Status Aplikasi Saat Ini (Current State)

Frontend shell & design system **sudah selesai di-scaffold dan terverifikasi jalan** di Expo Web dan iOS 27.3 Simulator:

* **Frontend Stack (Sudah Terpasang):** React Native `0.88.2` + Expo SDK `58` + TypeScript strict + Expo Router (`typedRoutes`) + NativeWind v4 (`Tailwind v3.4.19`) + TanStack Query + Zustand + React Hook Form + Zod + Lucide Icons + Vitest (`pnpm`).
* **Design System:** Dark Forest Editorial (`DESIGN.md` — `#111A14`, `#203627`, `#18281D`, `#E8FF40`, `#9DC4D5`, `#EFEFEF`, zero gradients).
* **Rute Aplikasi yang Sudah Ada (Menunggu Integrasi Backend):**
  * `/(tabs)/index` — **Home Dashboard** (saat ini Empty State; akan menampilkan ringkasan *Pending to Collect*, *Active Shared Goals*, dan *Recent Split Bills*).
  * `/(tabs)/goals` — **Shared Goals List** (daftar grup Patungan Mode A & Mode B).
  * `/(tabs)/friends` — **Friends & Circle** (QR profil pribadi, invite link, daftar teman).
  * `/(tabs)/profile` — **Profile & Saved Payout Info** (autentikasi akun, rekening bank & QRIS default host/bendahara).
  * Center `[Scan]` Hub Modal -> menavigasi ke:
    * `/scan/receipt` — **Snap-to-Split** (sudah ada toggle `Proportional Tax` vs `Equal Split` di Zustand; menunggu kamera, Edge Function OCR Gemini, assign item, dan simpan ke Supabase).
    * `/scan/friend-qr` — **Scan Friend QR** (menunggu Auth & tabel `friendships`).
    * `/scan/transfer-proof` — **Upload Transfer Proof** (menunggu Storage & tabel `goal_contributions`).
  * `/goals/new` — **Create Shared Goal** (sudah ada form React Hook Form + Zod untuk `title`, `targetAmount`, dan `mode`: `treasurer` / `self_managed`; menunggu simpan ke Supabase).
  * `/bill/[token]` — **Public Read-Only Shareable Bill** (sudah ada rute dinamis web & mobile; menunggu RPC publik `share_token`).
  * `/api/` (folder disiapkan) — menunggu Vercel Function `/api/bill-card/[token]` (`@vercel/og`).

---

## 3. Stack Backend yang Sudah Terkunci (WAJIB DIPATUHI)

> **Catatan penting untuk pembuat PRD:** **JANGAN** mengubah stack ke Express/NestJS/MongoDB atau membuat sistem autentikasi/hashing password manual. Seluruh PRD backend wajib dirancang di atas arsitektur berikut:

| Komponen | Teknologi Terkunci | Peran Spesifik |
| :--- | :--- | :--- |
| **Database** | **Supabase Cloud (PostgreSQL)** | Penyimpanan relasional 9 tabel inti + `CHECK` constraints + transaksi/RPC atomik + **Row Level Security (RLS)** ketat di semua tabel. |
| **Authentication** | **Supabase Auth** | Google Sign-In + Email/Password (hashing password, JWT, refresh token ditangani penuh oleh Supabase Auth). |
| **Realtime Sync** | **Supabase Realtime** | Pembaruan progres saldo grup & status konfirmasi setoran Patungan secara *real-time* di HP seluruh anggota. |
| **File Storage** | **Supabase Storage (Private Buckets)** | Menyimpan foto struk (`receipts`), bukti transfer (`transfer-proofs`), dan gambar QRIS pribadi (`payout-qris`) secara privat dengan *signed URL*. |
| **Serverless Backend / AI Proxy** | **Supabase Edge Functions (Deno/TypeScript)** | Proxy aman untuk memanggil **Gemini Flash Vision API** (API key di server *secrets*), validasi payload/output Zod, dan *rate limiting* per user. |
| **Public Bill Image & OG Preview** | **Vercel Function (`@vercel/og` / Satori)** di `/api/bill-card/[token]` | Render PNG kartu tagihan siap kirim WhatsApp + preview *Open Graph* pada domain yang sama dengan Expo Router Web (`/bill/[token]`). |

---

## 4. Rincian Fitur MVP & Alur Backend

### 4.1. Autentikasi, Profil & Saved Payout Info
* **Sign Up / Sign In:** Google Sign-In & Email/Password via Supabase Auth. Trigger database otomatis membuat baris profil di tabel `users` saat akun baru terdaftar.
* **Guest Mode Lokal:** Pengguna tetap bisa mengakses fitur *split bill* cepat secara lokal tanpa login; namun menyimpan riwayat ke cloud, *Add Friend*, dan bergabung ke *Shared Goals* memerlukan akun terautentikasi.
* **Profil & Payout Info:** Pengguna dapat mengatur `username` unik, `display_name`, dan menyimpan informasi pembayaran (`payment_info`: daftar rekening bank / e-wallet, nomor rekening, nama pemilik, default flag, serta opsional gambar QRIS) agar otomatis muncul di kartu tagihan *split bill* maupun halaman *Treasurer Mode*.

### 4.2. Pertemanan / Circle (`Add Friend` & `Invite Link`)
* **Add Friend:** Pencarian berdasarkan `username` persis/prefix atau scan **QR Code profil** (`saveyourupiah://friend/<username_or_id>`).
* **Status Relasi:** `pending` -> `accepted` (serta opsi tolak/hapus teman; cegah permintaan duplikat atau *self-friend*).
* **Invite Link / Kode Grup Patungan:** Setiap `shared_goals` memiliki `invite_code` unik agar teman bisa langsung masuk ke grup Patungan tanpa wajib *add friend* terlebih dahulu.

### 4.3. Snap-to-Split Nongkrong (AI OCR + Kalkulasi Deterministik)
1. **Kompresi & Scan Struk (Edge Function `scan-receipt`):**
   * Klien mengompresi & me-resize foto struk sebelum dikirim ke Supabase Edge Function.
   * Edge Function memverifikasi JWT user, mengecek *rate limit* harian per user, memanggil **Gemini Flash Vision API** dengan *Structured JSON Output*, memvalidasi hasil dengan **Zod**, lalu mengembalikan JSON terstruktur:
     * `items`: `[{ name, qty, unit_price }]`
     * `subtotal`, `tax_amount`, `service_amount`, `discount_amount`, `grand_total`
   * Jika gambar buram/gagal dibaca, kembalikan error terstruktur agar klien langsung menawarkan fallback **Manual Entry**.
2. **Koreksi Manual & Assign Peserta:**
   * Host dapat mengedit item/harga/pajak/service/diskon.
   * Peserta dapat dipilih dari daftar teman (`user_id` terisi) atau diketik sebagai tamu (`user_id = NULL`, `guest_name` terisi).
   * Satu item dapat dialokasikan ke 1 orang atau dibagi ke beberapa orang (*shared item*) melalui tabel relasi `split_item_assignments` dengan bobot `share_weight` (default `1`).
3. **Kalkulasi & Penyimpanan Atomik:**
   * Perhitungan total per peserta dilakukan 100% oleh fungsi matematika deterministik (`calculateSplitBill`) dengan 2 mode: `proportional` (default) atau `equal`, termasuk aturan pembulatan Rupiah agar jumlah tagihan seluruh peserta selalu **sama persis** dengan `grand_total`.
   * Penyimpanan sesi split (`split_bills` + `split_participants` + `split_items` + `split_item_assignments`) dilakukan secara atomik (RPC/transaksi PostgreSQL) sekaligus menghasilkan `share_token` acak kriptografis.
   * Host dapat menandai status pembayaran tiap peserta (`is_paid`: lunas/belum).

### 4.4. Output Shareable Publik (`/bill/[token]` & `/api/bill-card/[token]`)
* **Tautan Web Publik Read-Only (`/bill/[token]`):**
  * Bisa dibuka siapa saja tanpa login.
  * Mengambil data hanya melalui fungsi RPC PostgreSQL `get_public_bill_by_token(p_share_token)` (read-only, mengembalikan judul, tanggal, rincian item & total per peserta, status bayar, dan info rekening/QRIS Host yang relevan — **tanpa** mengekspos email, daftar teman, atau data akun privat lain).
* **Kartu Tagihan PNG & OG Preview (`/api/bill-card/[token]`):**
  * Vercel Function (`@vercel/og` / Satori) mengambil data dari RPC publik yang sama dan merender gambar PNG bertema Dark Forest Editorial (siap simpan/kirim ke WhatsApp & dipakai sebagai meta tag `og:image` dinamis pada `/bill/[token]`).

### 4.5. Shared Goals / Patungan Real-time (Pola A & Pola B)
* **Pembuatan Grup:** Membuat `shared_goals` dengan `title`, `target_amount` (Rupiah), `mode` (`treasurer` atau `self_managed`), `deadline` opsional, `invite_code` unik, dan otomatis mendaftarkan pembuat sebagai `admin` (dan `treasurer` jika Mode A) di `goal_members`.
* **Pola A — Treasurer Mode (`treasurer`):**
  1. Bendahara mencantumkan rekening/QRIS tujuan khusus (`payment_destination`).
  2. Anggota mentransfer di luar aplikasi lalu mengunggah bukti transfer (foto ke private bucket `transfer-proofs`) dan mencatat nominal ke `goal_contributions` dengan status awal `pending`.
  3. **Hanya Bendahara (`treasurer_user_id`)** yang boleh mengubah status `pending` -> `confirmed` atau `rejected` melalui fungsi RPC atomik (mengisi `confirmed_by` & timestamp, mencegah *double-confirm* dan mencegah anggota biasa menyetujui setorannya sendiri).
  4. Progres terkumpul terbarui secara *real-time* (Supabase Realtime) di seluruh anggota grup.
* **Pola B — Self-Managed / Accountability Mode (`self_managed`):**
  1. Uang disimpan di rekening masing-masing anggota (`treasurer_user_id = NULL`).
  2. Setiap anggota memiliki `personal_target` dan mencatat setoran pribadinya ke `goal_contributions` (status langsung `confirmed` oleh dirinya sendiri; `proof_image_url` opsional).
  3. Backend mendukung perhitungan progres kolektif, progres per anggota, dan **streak nabung mingguan** (*weekly group/personal streak*).

### 4.6. Agregasi Dashboard Home
* **Pending to Collect:** Total Rupiah yang masih belum dibayar (`is_paid = false`) dari *split bills* milik user sebagai Host, beserta jumlah peserta yang belum melunasi.
* **Active Shared Goals Preview:** Ringkasan grup Patungan aktif (terkumpul vs target, mode, jumlah bukti `pending` yang perlu dikonfirmasi jika user adalah Bendahara, atau status streak untuk Mode B).
* **Recent Split Bills:** Daftar sesi *split bill* terbaru milik user (baik sebagai Host maupun sebagai peserta terdaftar) beserta rasio `paid / total participants`.

---

## 5. Rancangan Skema Data Konseptual (9 Tabel PostgreSQL)

> Gunakan `uuid` untuk Primary Key, `bigint` untuk semua nominal uang Rupiah (hindari `float`/`numeric` desimal untuk mencegah galat presisi), `timestamptz` untuk seluruh waktu, serta `CHECK` constraints untuk integritas data.

| No | Tabel | Fungsi Utama | Field Kunci & Catatan Teknis |
| :--- | :--- | :--- | :--- |
| 1 | `users` | Profil akun publik-terbatas & info payout | `id` (FK ke `auth.users`), `username` (unique, lowercase), `display_name`, `avatar_url`, `payment_info` (jsonb terstruktur), `created_at`, `updated_at` |
| 2 | `friendships` | Relasi pertemanan antar akun | `id`, `requester_id`, `addressee_id`, `status` (`pending`, `accepted`), `created_at`, `updated_at`; cegah duplikat pasangan & `requester_id <> addressee_id` |
| 3 | `split_bills` | Header sesi Snap-to-Split | `id`, `host_user_id`, `share_token` (unique, acak kriptografis), `title`, `receipt_image_path` (path private storage), `subtotal_amount`, `tax_amount`, `service_amount`, `discount_amount`, `grand_total`, `split_mode` (`proportional`, `equal`), `created_at`, `updated_at` |
| 4 | `split_participants` | Peserta sesi split (akun atau *guest*) | `id`, `bill_id`, `user_id` (**nullable** untuk guest), `guest_name`, `calculated_total` (`bigint >= 0`), `is_paid` (`boolean`), `paid_at`; constraint: minimal salah satu `user_id` atau `guest_name` terisi |
| 5 | `split_items` | Daftar item hasil struk/manual | `id`, `bill_id`, `item_name`, `unit_price` (`bigint >= 0`), `quantity` (`integer > 0`), `sort_order` |
| 6 | `split_item_assignments` | Relasi *many-to-many* alokasi item ke peserta | `id`, `item_id`, `participant_id`, `share_weight` (`numeric/integer > 0`, default `1`); unique `(item_id, participant_id)` |
| 7 | `shared_goals` | Grup Patungan (Mode A & Mode B) | `id`, `title`, `target_amount` (`bigint > 0`), `mode` (`treasurer`, `self_managed`), `treasurer_user_id` (nullable, wajib jika `treasurer`), `payment_destination` (jsonb), `invite_code` (unique), `deadline` (nullable), `created_by`, `created_at` |
| 8 | `goal_members` | Keanggotaan & peran dalam grup Patungan | `id`, `goal_id`, `user_id`, `role` (`admin`, `treasurer`, `member`), `personal_target` (`bigint`), `joined_at`; unique `(goal_id, user_id)` |
| 9 | `goal_contributions` | Catatan setoran & bukti transfer | `id`, `goal_id`, `member_id`, `amount` (`bigint > 0`), `proof_image_path` (nullable), `status` (`pending`, `confirmed`, `rejected`), `confirmed_by` (nullable), `confirmed_at` (nullable), `rejection_reason` (nullable), `created_at` |

---

## 6. Kebutuhan Keamanan Backend (Prioritas Tinggi untuk PRD)

Keamanan adalah kekhawatiran utama pemilik produk (pencegahan kebocoran token, password, data pengguna lain, dan penyalahgunaan API). PRD backend **wajib merinci seluruh poin berikut**:

1. **Trust Boundaries & Secret Hygiene:**
   * Aplikasi mobile/web **hanya** menyimpan `EXPO_PUBLIC_SUPABASE_URL` dan `EXPO_PUBLIC_SUPABASE_ANON_KEY` (publishable key).
   * `SUPABASE_SERVICE_ROLE_KEY` dan `GEMINI_API_KEY` **wajib** disimpan hanya di server (*Supabase Edge Function Secrets* / *Vercel Server Env*), tidak pernah terekspos ke klien atau masuk Git.
2. **Row Level Security (RLS) Wajib di Semua 9 Tabel:**
   * Definisikan matriks akses eksplisit (`SELECT`, `INSERT`, `UPDATE`, `DELETE`) untuk setiap tabel dan peran (`anon`, `authenticated`, `host`, `participant`, `treasurer`, `admin`, `member`).
   * **Anti-Privilege Escalation:**
     * Di Mode A (`treasurer`), anggota biasa **tidak boleh** bisa meng-update kolom `status` atau `confirmed_by` pada `goal_contributions` miliknya sendiri.
     * User A tidak boleh bisa membaca/mengedit `split_bills`, `goal_contributions`, atau `payment_info` milik user/grup yang bukan bagiannya.
     * `anon` tidak boleh punya akses `SELECT` langsung ke tabel `users`, `split_bills`, `shared_goals`, atau tabel privat lainnya.
3. **Keamanan Rute Publik `/bill/[token]`:**
   * `share_token` wajib acak berentropi tinggi (mis. min 128-bit / URL-safe base64url atau nanoid 21+ karakter) agar tidak bisa di-enumerasi.
   * Akses baca publik hanya melalui fungsi RPC PostgreSQL `SECURITY DEFINER` dengan `SET search_path = public, pg_temp` dan proyeksi kolom minimal yang benar-benar diperlukan UI kartu tagihan.
4. **Keamanan Supabase Storage:**
   * Semua bucket gambar sensitif (`receipts`, `transfer-proofs`, `payout-qris`) disetel **Private**.
   * Validasi MIME type (`image/jpeg`, `image/png`, `image/webp`) dan batas ukuran file (mis. maks 5 MB setelah kompresi klien).
   * Struktur path berbasis kepemilikan/grup (mis. `{user_id}/{bill_id}.jpg` atau `{goal_id}/{user_id}/{contribution_id}.jpg`) yang ditegakkan oleh RLS `storage.objects`.
   * Akses tampilan gambar menggunakan *Signed URL* berdurasi pendek; sertakan rencana kebijakan retensi/pembersihan foto struk lama.
5. **Keamanan Edge Function `scan-receipt` (Gemini Vision):**
   * Wajib verifikasi Bearer JWT Supabase Auth sebelum memproses permintaan.
   * Terapkan *rate limiting* per pengguna (mis. batas scan per jam & per hari di tabel kuota/log) untuk mencegah pembengkakan tagihan API Vision.
   * Validasi ukuran & tipe gambar, sanitasi/validasi respon JSON Gemini dengan **Zod**, serta tangani error tanpa mengembalikan detail internal/stack trace ke klien.
6. **Integritas Transaksi & Anti Race-Condition:**
   * Operasi kritis (menyimpan split bill + semua relasinya, bergabung ke grup via `invite_code`, dan konfirmasi/penolakan transfer bendahara) wajib menggunakan fungsi RPC/transaksi atomik dengan validasi state (`WHERE status = 'pending'`) agar kebal dari *double-confirm* atau data parsial.
7. **Security Verification & Acceptance Checklist (Wajib Lulus Sebelum Beta):**
   * Menjalankan **Supabase Security & Performance Advisors** tanpa temuan *critical/warning* keamanan.
   * *Negative tests* RLS (User A gagal baca/edit/hapus data User B; anggota biasa gagal confirm transfer sendiri; `anon` ditolak membaca seluruh tabel privat).
   * Pengujian Storage (upload non-gambar atau lintas folder user ditolak).
   * Pengujian *bundle* klien untuk memastikan tidak ada *secret key* yang terbawa.

---

## 7. Di Luar Cakupan MVP (Out of Scope PRD Ini)

Jangan sertakan fitur berikut ke dalam PRD backend v1.0:
* Penyimpanan saldo uang sungguhan, *virtual account*, atau integrasi *payment gateway* (melanggar prinsip Non-Custodial).
* AI Financial Persona / Weekly Roast & analitik pengeluaran lanjutan (Fase 3).
* OS Share Sheet screenshot QRIS otomatis (Fase 2).
* Push notification kompleks (cukup Supabase Realtime in-app untuk MVP; push notification bisa dicatat sebagai *future extension*).

---

## 8. Output PRD Backend yang Diharapkan dari Generator (`ngodingpakeai.com`)

Tolong hasilkan dokumen **PRD Sistem Backend (`BACKEND_PRD.md`)** yang terstruktur, siap langsung diaudit dan diimplementasikan ke Supabase Cloud + Vercel, mencakup:
1. **System Architecture & Trust Boundaries** (diagram alur & tanggung jawab Mobile/Web, Supabase Auth/DB/RLS/Realtime/Storage/Edge Functions, dan Vercel OG Function).
2. **Detailed PostgreSQL Schema & Migration Spec** (DDL lengkap 9 tabel + tipe data `bigint`/`uuid`/`timestamptz`, `CHECK` constraints, `ON DELETE` rules, indexes, dan trigger `auth.users` -> `public.users`).
3. **Complete RLS Policy Matrix** (tabel per tabel untuk `SELECT`, `INSERT`, `UPDATE`, `DELETE` beserta kondisi SQL-nya).
4. **RPC & Edge Function API Contracts** (input schema Zod, output JSON, HTTP status/error codes standar, rate limit spec, dan aturan atomisitas untuk `scan-receipt`, `create_split_bill`, `get_public_bill_by_token`, `join_goal_by_invite_code`, `review_goal_contribution`, dan `get_home_dashboard`).
5. **Storage Buckets & Media Retention Policy** (struktur folder, MIME/size limit, RLS policy, dan signed URL TTL).
6. **Vercel Public Share & OG Card Contract** (`/bill/[token]` dynamic meta tag + `/api/bill-card/[token]` caching & fallback).
7. **Security Testing & Verification Plan** (checklist *negative tests* RLS, validasi Advisors, dan *task breakdown* implementasi bertahap).
