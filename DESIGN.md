# DESIGN.md: Warmadai (POS & Buku Kas Warung Madura 24 Jam)

## Identitas & Arah Desain
- **Nama Produk:** Warmadai
- **Wordmark / Logo (R-23):** Wordmark tipografis `WARMADAI` dengan lencana `W` gradasi Fly.io orchid-violet-indigo (`#8919C9` → `#7C3AED` → `#4F46E5`) dibalut bibir cahaya atas `0.5px` dan bayangan optik khas Master UI.
- **Karakter Visual:** **Master UI v2.5.2 Tactile Material × Palet Brand Fly.io** — mempertahankan sepenuhnya warna **primary** (Violet→Indigo), **secondary** (Cool Lavender-Indigo), dan **accent** (Ocean-Teal→Sky-Blue) dari palet Fly.io Warmadai, dipadukan dengan tangga material fisik Master UI (`base` → `tray` → `inset`/`well` → `raised`/`sheet` → `floating`), kontur `0.5px`, specular top highlight, squircle progressive enhancement, dan micro-lift `0.5px` saat hover / press sink `60ms`.
- **Design Read:** Reading this as: 24-hour operational POS and profit-sharing accounting app for Warung Madura keepers and owners, combining Master UI v2.5.2 Moonstone and Obsidian tactile material craft with the original Fly.io violet-indigo primary, lavender-indigo secondary, and ocean-teal/sky-blue accent palette, dial ENERGY 2 / RHYTHM 1 / MOTION 1.

## Three Dials
- **Dial:** `ENERGY 2 / RHYTHM 1 / MOTION 1`
- **ENERGY 2 (Tactile Material Craft + Fly.io Palette):** Permukaan berlapis cahaya atas (`--mui-highlight`), kontur `0.5px`, dan bayangan optik bertahap khas Master UI dengan identitas warna Fly.io: Primary Violet→Indigo (`#7C3AED`→`#4F46E5`), Secondary Cool Lavender-Indigo, dan Accent Ocean-Teal→Sky-Blue (`#0F766E`→`#0369A1`).
- **RHYTHM 1 (Uniform & Predictable):** Pola grid Quick-Pad, tab katalog, kartu dompet, dan tabel buku besar tetap seragam agar kasir 24 jam bekerja cepat dengan memori otot.
- **MOTION 1 (Tactile Lift, Press Sink, & Sliding Sheet Only):** Kontrol terangkat `0.5px` saat hover dan tenggelam ke dalam sumur saat ditekan (`60ms` press, `160ms` glide `cubic-bezier(0.22, 1, 0.36, 1)`), indikator lembaran geser pada `SegmentedControl`, dan transisi overlay halus. Seluruh gerak berhenti pada `prefers-reduced-motion: reduce`.

## Tangga Material & Palet Warna Fly.io × Master UI (Terverifikasi WCAG AA 5.47:1 hingga 17.00:1)
Seluruh 37 pasangan warna teks-latar di Tema Siang dan Tema Shift Malam telah dihitung secara matematis dengan rumus WCAG 2.x (semua >= `5.47:1`).

### Tema Siang (Light: Moonstone-Alabaster + Fly.io Primary / Secondary / Accent)
- **Tangga Permukaan:**
  - `--mui-surface-base`: `#FAF8FF` (kanvas alabaster lembut)
  - `--mui-surface-tray`: `#F2EEFA` (nampan cekung lavender-indigo)
  - `--mui-surface-inset`: `#F3EFFA` → hover `#EBE5F7` (sumur input, select, OTP, track segmented, well stat)
  - `--mui-surface-raised` → `--mui-surface-raised-low`: `#FFFFFF` → `#FCFAFF` (kartu terangkat)
  - `--mui-surface-floating`: `#FFFFFF` (modal, dialog, drawer, select popover)
- **Tinta:** `--mui-text-strong`: `#22183C` (`15.77:1`), `--mui-text-body`: `#3A3054` (`12.13:1`), `--mui-text-muted`: `#554B73` (`7.95:1` di raised, `6.96:1` di tray, `7.02:1` di inset)
- **Primary (Fly.io Violet → Indigo):**
  - Tombol primer & lencana: `#7C3AED` → `#4F46E5` dengan teks `#FFFFFF` (`5.70:1`–`6.29:1`), hover `#6D28D9` → `#4338CA` (`7.10:1`+), brand mark `#8919C9` → `#7C3AED` → `#4F46E5`
  - Teks & indikator aktif primary: `#6D28D9` (`7.10:1` di raised, `6.10:1` di tint `#F3EAFF`)
- **Secondary (Fly.io Cool Lavender-Indigo):**
  - Kontrol sekunder terangkat: `#FFFFFF` → `#F7F4FD`, teks `#22183C` (`15.28:1`), kontur indigo halus `rgba(79, 70, 229, 0.20)` → hover `rgba(124, 58, 237, 0.42)`
- **Accent (Fly.io Ocean-Teal → Sky-Blue, Checkout & Profit):**
  - Tombol accent: `#0F766E` → `#0369A1` dengan teks `#FFFFFF` (`5.47:1`–`5.93:1`), hover `#0D615A` → `#075985`
  - Teks profit/sukses: `#0D6466` (`6.93:1` di raised, `6.25:1` di `#E5F6FF`)
- **Semantic Status:**
  - Warning: `#854D0E` di `#FEF5E7` (`6.34:1`)
  - Danger: `#9F1239` di `#FCEBF2` (`6.99:1`), solid `#BE123C` → `#9F1239` (`6.29:1`+)
  - Info: `#1D4ED8` di `#EEF2FF` (`5.99:1`)

### Tema Shift Malam (Dark: Obsidian-Indigo + Fly.io Primary / Secondary / Accent)
- **Tangga Permukaan:**
  - `--mui-surface-base`: `#151122` (kanvas obsidian-indigo)
  - `--mui-surface-tray`: `#110D1C` (nampan cekung gelap)
  - `--mui-surface-inset`: `#130F21` → hover `#171228` (sumur input & track)
  - `--mui-surface-raised` → `--mui-surface-raised-low`: `#1F1933` → `#1A142B` dengan pendaran atas halus `rgba(196, 181, 253, 0.07)`
  - `--mui-surface-floating`: `#251E3D` (modal, dialog, drawer, select popover)
- **Tinta:** `--mui-text-strong`: `#F6F4FF` (`17.00:1`), `--mui-text-body`: `#DDD6F2` (`12.03:1`), `--mui-text-muted`: `#B8AED4` (`8.07:1` di raised, `9.15:1` di tray, `8.98:1` di inset)
- **Primary (Fly.io Violet → Indigo & Pastel Lavender):**
  - Tombol primer: `#7C3AED` → `#4F46E5` dengan teks `#FFFFFF` (`5.70:1`–`6.29:1`), brand mark `#A02BE4` → `#7C3AED` → `#4F46E5`
  - Teks & indikator aktif primary: `#C4B5FD` (`9.14:1` di raised, `7.96:1` di tint `#2D1F52`)
- **Secondary (Fly.io Midnight Indigo-Lavender):**
  - Kontrol sekunder terangkat: `#2C2448` → `#231C3A`, teks `#F6F4FF` (`14.32:1`), kontur lavender `rgba(196, 181, 253, 0.16)` → hover `rgba(196, 181, 253, 0.34)`
- **Accent (Fly.io Ocean-Teal → Sky-Blue & Pastel Sky `#7DD3FC`):**
  - Tombol accent: `#0F766E` → `#0369A1` dengan teks `#FFFFFF` (`5.47:1`–`5.93:1`)
  - Teks profit/sukses: `#7DD3FC` (`10.12:1` di raised, `8.56:1` di `#152C42`)
- **Semantic Status:**
  - Warning: `#FDE047` di `#35271A` (`10.94:1`)
  - Danger: `#FDA4AF` di `#3A1B33` (`8.02:1`), solid `#BE123C` → `#9F1239` (`6.29:1`+)
  - Info: `#A5B4FC` di `#202247` (`7.63:1`)

## Tipografi (Self-Hosted `@fontsource` untuk Offline-First)
- **Sans UI:** `Plus Jakarta Sans` (tracking rapat `-0.02em` pada judul, bobot kontrol terukur `500`/`600` ala Master UI).
- **Mono Numerik:** `JetBrains Mono` dengan `font-variant-numeric: tabular-nums` dan `white-space: nowrap` pada sel angka tabel untuk Rupiah, kuantitas stok, kode nota, PIN, dan diagnosa selisih.

## Keputusan Komponen & Alasan (R-31)
- **Squircle & Radius Bertingkat (R-11):** Progressive enhancement `corner-shape: squircle` dengan skala radius terkalibrasi (`chip 6px`, `control-sm 8px`, `control 10px`, `control-lg 12px`, `surface 16px`, `dialog 20px`).
- **Elevasi Optik Bertahap (R-12):** Hanya permukaan terangkat (`sheet`, `btn`, `floating dialog`) yang membawa bayangan optik halus; input, track segmented, dan sub-metrik tenggelam ke dalam sumur (`--mui-shadow-well`).
- **Backdrop-Blur Terbatas (R-10):** `backdrop-filter: blur(3px)` hanya dipakai pada lapisan scrim modal/drawer (maksimal 1 elemen aktif sekaligus).
- **Komponen Khas Master UI:** `Button` (raised secondary / primary violet-indigo / accent ocean-teal / quiet / danger), `Card` (`sheet` / `tray` / `well`), `Input` & `Select` (cut-in well dengan violet focus halo), `Tabs` (hairline underline primary), `Segmented Control` (well + gliding raised sheet), `Table` (hairline rows + single-line numeric alignment), `Badge`, `Alert`, `Progress`, `Empty`, `Spinner`, `Kbd`, `Checkbox`, `Dialog`, `Nav` (sidebar dengan penanda garis orchid-indigo `2.5px`), `Navbar`, `Tabbar`, serta `OTP` + `Keypad` untuk layar PIN 6 digit.
- **Aksesibilitas, `@ui-sdk/react`, & Mobile (R-03, R-32, R-39):** Kontrol kasir mempertahankan primitif `@ui-sdk/react/*` lengkap dengan atribut `data-agent-confirm`, tap target >= `44px`, `cursor: pointer`, fokus keyboard jelas di kedua tema, dan nol horizontal overflow di `375px`.
- **Copywriting (R-02, R-16, R-38):** Nol em dash (`—`) di teks UI, nol istilah infrastruktur di UI, nol data fiktif, dan lengkap 3 state (empty dengan aksi, loading informatif, error dengan coba lagi).
