# Plan Awal: saveyourupiah (Snap-to-Track Finance & Goal Manager)

Dokumen ini adalah blueprint awal untuk pengembangan aplikasi mobile **saveyourupiah** (*Snap-to-Track Finance & Goal Manager*, Android & iOS). Dirancang sebagai titik awal (*source of truth*) untuk dibawa ke **Google Antigravity** guna pemecahan teknis lebih lanjut, perancangan database, dan implementasi bertahap.

## 1. Visi Produk & Prinsip Pengembangan

### Masalah yang Diselesaikan

Aplikasi pencatat keuangan pada umumnya cepat ditinggalkan karena terasa seperti pekerjaan tambahan (input manual yang melelahkan) dan bersifat menghakimi (hanya menampilkan angka pengeluaran). Aplikasi ini mengambil sudut pandang **sosial, praktis, dan bebas ribet**—dimulai dari kebutuhan nyata sehari-hari di lingkaran pertemanan: membagi tagihan nongkrong dan patungan bersama.

### Prinsip Pengembangan (Anti-Rush)

1. **MVP First**: Fokus penuh menyelesaikan fitur inti yang pasti terpakai terlebih dahulu. Fitur AI berat (seperti AI Persona/Roast) dan *polish* animasi tingkat lanjut ditahan ke fase berikutnya.
2. **Zero-Friction untuk Pengguna Baru**: Teman yang hanya ingin melihat rincian tagihan nongkrong tidak dipaksa membuat akun terlebih dahulu.
3. **Bukan Dompet Digital (Non-Custodial)**: Aplikasi **tidak menyimpan atau menampung uang sungguhan** agar tidak memerlukan izin Penyelenggara Jasa Pembayaran (PJP) Bank Indonesia. Aplikasi bertindak murni sebagai *Buku Kas Pintar & Pelacak Progres Real-time*.
4. **Pemisahan Tegas AI vs Logika Program**: AI hanya digunakan untuk membaca/ekstraksi gambar struk; seluruh perhitungan matematika (pembagian item, pajak, *service charge*, diskon, dan total) wajib 100% menggunakan kode program agar akurat.

## 2. Target Platform, Framework & Tech Stack (Terkunci)

Seluruh keputusan *framework*, *library*, dan infrastruktur berikut disepakati sebagai standar teknis awal MVP agar pengembangan di Android, iOS, dan Web (*share link*) tetap satu codebase, cepat, dan mudah dipelihara.

### 2.1. Tabel Ringkasan Tech Stack

| Layer / Kebutuhan | Pilihan Utama | Alasan & Peran |
| :--- | :--- | :--- |
| **Framework Mobile & Web** | **React Native + Expo (SDK terbaru, TypeScript strict, Development Build)** | Satu basis kode untuk Android, iOS, dan Web Export; siap untuk *native module* dan pengujian di MacBook (iOS Simulator/Xcode). |
| **Navigasi & Share Link Web** | **Expo Router** (hosting web di **Vercel**) | *File-based routing* untuk mobile (tabs/stack) sekaligus halaman web publik `/bill/[token]` dalam satu repo. |
| **Styling & Ikon** | **NativeWind v4 (Tailwind CSS)** + komponen custom ringan + **Lucide Icons** | Konsisten di Android, iOS, & Web; cepat di-iterasi dan mudah dipoles ke gaya iOS di Fase 2. |
| **State & Validasi** | **TanStack Query** + **Zustand** + **React Hook Form** + **Zod** | TanStack Query untuk cache/server state Supabase; Zustand untuk state *draft/wizard* split bill; RHF + Zod untuk validasi form & output JSON AI. |
| **Backend & Database** | **Supabase Cloud** (PostgreSQL, RLS, Auth, Realtime, Storage, Edge Functions) | *Real-time sync* Patungan, penyimpanan foto struk/bukti transfer, serta Edge Functions sebagai proxy aman untuk API eksternal. |
| **Autentikasi** | **Supabase Auth** (Google Sign-In + Email/Password) | Login cepat untuk sinkronisasi cloud & Patungan; *split bill* cepat tetap bisa dijalankan tanpa login (*guest*). |
| **Receipt Vision / OCR** | **Gemini Flash Vision API** (via Supabase Edge Function + Structured JSON + Zod) | Akurasi tinggi untuk struk Indonesia yang beragam/kusut. Dipanggil dari sisi server agar API key tidak terekspos di aplikasi mobile. |
| **Media & QR Code (Klien)** | `expo-image-picker`, `expo-image-manipulator`, `expo-sharing`, `react-native-qrcode-svg` | Ambil foto struk, kompresi/resize di sisi klien sebelum upload/scan, QR code *Add Friend*, dan native share sheet. |
| **Kartu Tagihan & OG Preview** | **Vercel Function + `@vercel/og` (Satori)** di `/api/bill-card/[token]` | Render gambar PNG kartu tagihan dari server dalam repo & domain yang sama dengan web *share link* (sekaligus preview WhatsApp yang konsisten). |
| **Tooling & Testing** | **pnpm** + TypeScript strict + ESLint/Prettier + **Vitest** | Package manager cepat, standar kode rapi, dan unit test cepat untuk `calculateSplitBill`, parser Zod, dan logika pembulatan Rupiah. |
| **Build, Deploy & Monitoring** | **EAS Build & EAS Update** + Xcode/iOS Simulator + Vercel auto-deploy (Git) + **Sentry** (saat beta) | Uji coba cepat ke HP teman, update OTA untuk perubahan JS, auto-deploy web/API, dan monitoring error saat beta. |
| **Animasi & UX (Fase 2)** | **Reanimated, Gesture Handler, Skia, Expo Haptics** | Disiapkan untuk tahap *UI/UX polish* guna mencapai kelancaran 60–120fps khas aplikasi iOS native. |

### 2.2. Catatan Arsitektur Penting

* **Satu Repo (Single Codebase)**: Mobile (iOS/Android), halaman web ringan *share link* (`/bill/[token]`), dan Vercel Function generator kartu tagihan (`/api/bill-card/[token]`) berada dalam satu repository sehingga tipe data, skema Zod, dan utilitas matematika (`calculateSplitBill`) dipakai bersama tanpa duplikasi.
* **Dynamic OG Meta Tags untuk WhatsApp**: Karena Expo Router Web Export menghasilkan aset statis, siapkan Vercel Routing Middleware / handler kecil pada rute `/bill/[token]` untuk menyuntikkan `<meta property="og:image" content=".../api/bill-card/[token]" />` secara dinamis agar preview link di WhatsApp selalu menampilkan kartu tagihan.
* **Pemisahan Ekstraksi AI vs Kartu Tagihan**:
  * **Supabase Edge Function** bertanggung jawab untuk operasi backend sensitif (memanggil Gemini Flash Vision API dengan *secret key*, validasi payload, *rate limiting*).
  * **Vercel Function (`@vercel/og`)** bertanggung jawab merender PNG kartu tagihan & OG image langsung dari data publik read-only (`share_token`).

## 3. Cakupan Fitur MVP (Versi 1.0)

### 3.1. Sistem Akun & Pertemanan (Account & Add Friend)

Fitur akun dan pertemanan tetap dibangun sebagai fondasi ekosistem sosial aplikasi, namun tidak dibuat menjadi penghalang bagi fitur *split bill* cepat.

* **Autentikasi Akun**: Daftar/masuk cepat (misalnya Google Sign-In / Email) untuk sinkronisasi data ke *cloud*, riwayat transaksi pribadi, dan akses grup Patungan.
* **Fitur Add Friend**: Pengguna dapat menambahkan teman lewat *username*, QR code profil, atau pencarian akun untuk membentuk daftar *circle* yang sering diajak nongkrong atau patungan.
* **Invite Link & Kode Grup**: Opsi praktis untuk mengajak teman masuk ke grup Patungan tertentu tanpa harus melalui proses *add friend* yang panjang.

### 3.2. Snap-to-Split Nongkrong (Pintu Masuk Viral)

Fitur utama untuk membagi tagihan makan atau nongkrong secara cepat dan akurat.

* **Tanpa Wajib Login / Add Friend untuk Split Cepat**:
  * Host (pemotret struk) bisa langsung menggunakan fitur ini bahkan untuk teman yang belum memiliki akun aplikasi.
  * Host cukup mengetik nama panggilan teman yang bersangkutan (misalnya: *Budi*, *Sari*, *Dito*), atau memilih langsung dari daftar *Add Friend* jika teman tersebut sudah memiliki akun.
* **Alur Kerja AI + Kode Matematika**:
  1. **Scan Struk (AI Vision)**: Host memotret struk (atau unggah dari galeri). Gambar dikompresi terlebih dahulu di sisi klien sebelum dikirim ke Supabase Edge Function. AI hanya mengekstrak data ke format terstruktur: daftar item (`nama`, `qty`, `harga_satuan`), `subtotal`, `pajak`, `service_charge`, `diskon`, dan `grand_total`.
  2. **Koreksi Manual (Fallback)**: Host dapat mengedit nama/harga item dengan cepat jika ada hasil bacaan struk yang kurang tepat (misalnya struk terlipat atau buram).
  3. **Assign Peserta**: Host menandai siapa memesan apa (termasuk mendukung item yang dimakan bareng/dibagi rata ke beberapa orang).
  4. **Kalkulasi 100% Program**: Seluruh perhitungan dilakukan oleh kode matematika murni (bukan AI), dengan dua mode pembagian pajak & *service*:
     * **Mode Proporsional (Default)**: Beban pajak, *service charge*, dan diskon dibagi sesuai persentase subtotal pesanan masing-masing orang.
     * **Mode Bagi Rata**: Total pajak dan *service charge* dibagi sama rata ke seluruh peserta.
* **Output Shareable**: Menghasilkan **tautan web ringan** (`/bill/[token]`) melalui Expo Router Web di Vercel dan **kartu tagihan PNG** yang dirender oleh Vercel Function (`/api/bill-card/[token]` menggunakan `@vercel/og` / Satori) — konsisten baik sebagai gambar siap kirim ke WhatsApp maupun sebagai *OG preview* otomatis saat link dibagikan. Memuat rincian item per orang, nominal akhir, serta info rekening/QRIS Host.

### 3.3. Patungan / Shared Goal Bareng Circle

Fitur menabung bersama lintas bank dan *e-wallet* (BCA, BRI, SeaBank, Jago, DANA, GoPay, OVO, dll.) dengan transparansi penuh. Mendukung dua pola penggunaan:

#### Pola A: Sistem Bendahara (Dana Terkumpul di Satu Tempat)

Cocok untuk patungan liburan, beli kado bersama, atau acara kelas.

1. Grup menunjuk **1 orang sebagai Bendahara**.
2. Bendahara mencantumkan nomor rekening/QRIS khusus (disarankan memakai kantong terpisah seperti Kantong Bank Jago, BluSaving, atau *e-wallet* khusus agar tidak bercampur dengan uang pribadi).
3. Anggota mentransfer dana dari bank/e-wallet masing-masing, lalu mengunggah (*snap/upload*) bukti transfer ke grup Patungan.
4. Bendahara menerima notifikasi, memverifikasi dana masuk, lalu menekan tombol **"Konfirmasi Masuk"**.
5. Progres saldo grup langsung terbarui secara *real-time* di HP seluruh anggota, lengkap dengan daftar status siapa yang sudah setor dan siapa yang belum.

#### Pola B: Nabung Mandiri / Accountability Mode

Cocok jika anggota lebih nyaman menyimpan uang di rekening atau celengan masing-masing (misalnya target beli tiket konser atau barang impian masing-masing).

1. Setiap anggota menentukan komitmen target dan jadwal nabung bersama.
2. Uang tetap berada di tangan masing-masing (tidak dikirim ke bendahara).
3. Anggota mencatat setiap setoran pribadinya di grup agar progres kolektif dan *streak* nabung mingguan tetap terjaga sebagai motivasi bersama.

## 4. Rancangan Entitas Data Konseptual (Referensi Awal Backend)

Struktur tabel dasar ini dapat diperluas lebih detail di Google Antigravity saat mendesain skema PostgreSQL/Supabase:

| Entitas | Fungsi Utama | Field Kunci (Konseptual) |
| :--- | :--- | :--- |
| `users` | Profil akun pengguna | `id`, `username`, `display_name`, `avatar_url`, `payment_info` (rekening/QRIS opsional) |
| `friendships` | Relasi *Add Friend* antar pengguna | `id`, `requester_id`, `addressee_id`, `status` (`pending`, `accepted`) |
| `split_bills` | Header sesi Snap-to-Split | `id`, `host_user_id`, `share_token` (unik, untuk akses publik read-only), `title`, `receipt_image_url`, `tax_amount`, `service_amount`, `discount_amount`, `grand_total`, `split_mode` (`proportional`, `equal`) |
| `split_participants` | Peserta di satu sesi split (akun atau nama manual) | `id`, `bill_id`, `user_id` (nullable), `guest_name`, `calculated_total`, `is_paid` |
| `split_items` | Daftar item hasil ekstrak struk | `id`, `bill_id`, `item_name`, `unit_price`, `quantity` |
| `split_item_assignments` | Relasi alokasi item ke peserta (normalisasi *many-to-many*) | `id`, `item_id`, `participant_id`, `share_weight` (default `1`, mendukung pembagian porsi/qty) |
| `shared_goals` | Grup Patungan (Pola A & Pola B) | `id`, `title`, `target_amount`, `mode` (`treasurer`, `self_managed`), `treasurer_user_id` (nullable), `payment_destination`, `invite_code`, `deadline` |
| `goal_members` | Anggota grup Patungan | `id`, `goal_id`, `user_id`, `role` (`admin`, `treasurer`, `member`), `personal_target` |
| `goal_contributions` | Catatan setoran & bukti transfer | `id`, `goal_id`, `member_id`, `amount`, `proof_image_url` (nullable), `status` (`pending`, `confirmed`, `rejected`), `confirmed_by`, `created_at` |

## 5. Roadmap Bertahap (Di Luar MVP)

Fitur berikut sengaja ditunda agar pengerjaan versi 1.0 tetap fokus dan cepat selesai:

* **Fase 2 — Visual Polish & Zero-Friction Upgrade**:
  * Desain visual tingkat lanjut dan animasi mulus ala iOS (*spring physics*, *shared element transitions*, *haptic feedback*, *tabular rolling numbers*, efek *laser scan* struk).
  * **Radial Spring Fan-Out `[Scan]` Hub**: 3 lingkaran ikon keluar satu per satu (*staggered spring*, delay ~40–50ms) dari tombol tengah `[Scan]` dengan label singkat (`Receipt`, `Friend QR`, `Proof`) dan ikon `[Scan]` berputar halus menjadi `×` (tetap mengikuti gaya *flat matte* Dark Forest, tanpa efek *gooey blur*).
  * **Share Screenshot QRIS / E-Wallet**: Kirim langsung tangkapan layar bukti transfer dari galeri/Share Sheet HP ke aplikasi untuk pencatatan otomatis.
  * **Visual Goal yang Hidup**: Gambar target barang impian berubah bertahap dari buram/monokrom menjadi HD penuh warna sesuai persentase tabungan, plus tombol cepat *"Batal Jajan → Lempar ke Goal"*.
* **Fase 3 — AI & Gamifikasi Lanjutan**:
  * AI Financial Persona / Roast ringan mingguan (*Bestie Santai*, *Strict Coach*, *Roast Halus*).
  * Ringkasan kebiasaan pengeluaran otomatis dan *streak* lanjutan.

## 6. Panduan & Batasan untuk Pengerjaan di Google Antigravity

Saat melanjutkan dokumen ini di Google Antigravity, gunakan batasan berikut sebagai acuan arsitektur:

1. **Jangan gabungkan AI dengan perhitungan**: Buat fungsi utilitas matematika terpisah (`calculateSplitBill`) lengkap dengan *unit test* menggunakan **Vitest** untuk kasus pembulatan Rupiah, pajak bertingkat, *service charge*, dan diskon.
2. **Aturan pembulatan Rupiah harus deterministik**: `calculateSplitBill` wajib memiliki aturan alokasi sisa pembulatan (misalnya *Largest Remainder Method* atau selisih pembulatan dialokasikan ke Host) agar total tagihan seluruh peserta **selalu sama persis** dengan `grand_total` tanpa selisih 1 Rupiah pun.
3. **Prioritaskan alur fungsional dulu**: Bangun navigasi dasar, autentikasi, *Add Friend*, alur *Snap-to-Split*, dan *Patungan (Pola A & B)* hingga berjalan stabil sebelum masuk ke optimasi animasi kompleks.
4. **Skema tamu (*guest participant*) wajib didukung di database**: Kolom `user_id` pada tabel peserta *split bill* harus bersifat *nullable* agar nama manual tanpa akun tetap dapat diproses mulus.
5. **Gunakan tabel relasi untuk alokasi item**: Gunakan tabel `split_item_assignments` (bukan array `assigned_participant_ids` di `split_items`) agar relasi peserta-ke-item tervalidasi oleh *foreign key*, mudah di-*query*, dan fleksibel jika nanti perlu pembagian porsi/qty tidak rata.
6. **Keamanan akses publik (*share link*) tanpa login**: Tautan web ringan hasil *share* split bill wajib diakses menggunakan `share_token` acak/unik melalui kebijakan RLS *read-only* terbatas atau fungsi RPC/Edge Function—hanya mengembalikan kolom rincian tagihan yang relevan tanpa membuka tabel lain atau data pribadi pengguna.
7. **Keamanan API key & efisiensi kuota Vision/Storage**:
   * Panggilan ke Gemini Flash Vision API wajib melewati **Supabase Edge Functions** (API key disimpan di *secrets* server, tidak pernah ditaruh di kode aplikasi mobile).
   * Terapkan **kompresi dan *resize* gambar di sisi klien** sebelum diunggah ke Storage atau dikirim ke Vision API untuk menghemat biaya penyimpanan dan kuota token.
   * Siapkan *rate limiting* ringan per pengguna serta kebijakan retensi/pembersihan foto struk lama bila diperlukan.
8. **Hal yang perlu ditentukan berikutnya**:
   * Nama resmi aplikasi: **saveyourupiah** (sudah terkunci).
   * Detail wireframe tiap layar (Home, Snap-to-Split, Patungan, Friends, Profile) serta alur tampilan web publik untuk tautan *share* tagihan.
   * Parameter detail kuota panggilan API Vision & masa simpan foto struk di Supabase Storage.
