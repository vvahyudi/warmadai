# DESIGN.md: Warmadai (POS & Buku Kas Warung Madura 24 Jam)

## Identitas & Arah Desain
- **Nama Produk:** Warmadai
- **Wordmark / Logo (R-23):** Wordmark tipografis `WARMADAI` dengan lencana `W` bergradasi Fly.io orchid-violet-indigo (`#8919C9` → `#7C3AED` → `#4F46E5`).
- **Karakter Visual:** Soft Pastel Gradient Modern Ledger berpalet **Fly.io** — memadukan kanvas alabaster-lavender lapang dengan pendaran lembut orchid, violet, indigo, dan biru langit (*sky mist*) di atas tinta midnight indigo `#22183C` yang tajam untuk operasional kasir 24 jam.
- **Referensi & Palet Sumber:** Diambil langsung dari palet **Fly.io** yang diberikan pengguna:
  - Deep Midnight Indigo: `#22183C`
  - Vivid Orchid: `#A02BE4`
  - Royal Amethyst: `#8919C9`
  - Fly Primary Violet: `#7C3AED`
  - Electric Indigo: `#4F46E5`
  - Soft Periwinkle Violet: `#8B5CF6`
  - Sky Blue Mist: `#7DD3FC`
- **Design Read:** Reading this as: 24-hour operational POS and profit-sharing accounting app for Warung Madura keepers and owners, styled in a Fly.io-inspired soft pastel violet-indigo-sky gradient ledger aesthetic, dial ENERGY 2 / RHYTHM 1 / MOTION 1.

## Three Dials
- **Dial:** `ENERGY 2 / RHYTHM 1 / MOTION 1`
- **ENERGY 2 (Fly.io Pastel Atmosphere):** Kanvas mesh lembut berbasis alabaster `#FAF8FF` (siang) dan midnight indigo `#140E26` (malam) dengan pendaran radial orchid, periwinkle, dan sky mist yang tenang di balik kartu data berborder halus.
- **RHYTHM 1 (Uniform & Predictable):** Pola grid Quick-Pad, tab kategori, dan panel keranjang tetap konsisten agar memori otot kasir terbentuk cepat.
- **MOTION 1 (Hover, Active, & Sliding Indicator Only):** Indikator geser halus pada `SegmentedControl`, transisi tekan/hover instan, dan transisi modal/drawer ringan; seluruh animasi berhenti pada `prefers-reduced-motion: reduce`.

## Palet Warna Fly.io Soft Pastel Gradient (Terverifikasi WCAG AA >= 5.47:1)
Seluruh 33 pasangan teks-latar dan kedua ujung gradasi telah diverifikasi secara matematis (semua >= 5.47:1).

### Tema Siang (Light: Alabaster Lavender + Sky Mist Mesh)
- **Kanvas Mesh (`--canvas-mesh`):** Dasar `#FAF8FF` → `#F4F6FE` dengan 3 pendaran lembut dari `#A02BE4` (12%), `#7DD3FC` (28%), dan `#8B5CF6` (14%).
- `--bg-surface`: `#FFFFFF` (`--pastel-card`: `#FFFFFF` → `#FAF8FF`)
- `--bg-subtle`: `#F2EEFA` (track kontrol, chip kategori, latar sekunder)
- `--border-default`: `#E2DAEE` | `--border-strong`: `#B5A8CF`
- `--ink-primary`: `#22183C` (16.61:1 di white, 15.77:1 di alabaster, >= 14.62:1 di seluruh pastel wash)
- `--ink-muted`: `#554B73` (7.95:1 di surface, 6.96:1 di subtle)
- `--brand-primary` / `--gradient-brand`: `#7C3AED` → `#4F46E5` (5.70:1 hingga 6.29:1 dengan putih)
- `--gradient-brand-orchid`: `#8919C9` → `#7C3AED` → `#4F46E5` (lencana `W` & aksen utama)
- `--brand-primary-text`: `#6D28D9` (7.10:1 di surface, 6.10:1 di tint `#F3EAFF`)
- `--accent-profit` / `--gradient-profit`: `#0F766E` → `#0369A1` (Cool Ocean-Teal ke Sky-Blue serasi dengan `#7DD3FC`, 5.47:1 hingga 5.93:1 dengan putih)
- `--accent-profit-text`: `#0D6466` (6.93:1 di surface, 6.25:1 di sky-mint wash `#E5F6FF`)
- `--warn-text`: `#854D0E` di `#FEF5E7` (6.34:1) | `--danger-text`: `#9F1239` di `#FCEBF2` (6.99:1)

### Tema Shift Malam (Dark: Fly.io Midnight Indigo `#140E26` / `#22183C`)
- **Kanvas Aurora (`--canvas-mesh`):** Dasar `#140E26` → `#191230` dengan aurora redup orchid `#A02BE4` (18%), sky `#7DD3FC` (14%), dan indigo `#4F46E5` (16%).
- `--bg-surface`: `#22183C` (`--pastel-card`: `#261B44` → `#1E1536`)
- `--bg-subtle`: `#2C214A` | `--border-default`: `#3E3163` | `--border-strong`: `#6C5B9E`
- `--ink-primary`: `#F6F4FF` (17.23:1 di canvas, 15.27:1 di `#22183C`)
- `--ink-muted`: `#C6BCE0` (9.23:1 di `#22183C`, 8.20:1 di subtle)
- `--brand-primary` / `--gradient-brand`: `#7C3AED` → `#4F46E5` (5.70:1 hingga 6.29:1 dengan putih)
- `--brand-primary-text`: `#C4B5FD` (Pastel Lavender: 9.00:1 di `#22183C`, 7.64:1 di tint gelap)
- `--accent-profit` / `--gradient-profit`: `#0F766E` → `#0369A1` (5.47:1 hingga 5.93:1 dengan putih)
- `--accent-profit-text`: `#7DD3FC` (Pastel Sky Blue dari palet utama: 9.97:1 di `#22183C`, 8.34:1 di sky-teal tint)
- `--warn-text`: `#FDE047` di `#35271A` (10.94:1) | `--danger-text`: `#FDA4AF` di `#3A1B33` (8.02:1)

## Tipografi (Self-Hosted `@fontsource` untuk Offline-First)
- **Sans UI:** `Plus Jakarta Sans` (karakter ramah, modern, terbaca jelas di layar kasir ponsel maupun desktop).
- **Mono Numerik:** `JetBrains Mono` dengan `font-variant-numeric: tabular-nums` khusus untuk nominal Rupiah, kuantitas stok, kode nota, dan selisih akuntansi.

## Keputusan Komponen & Alasan (R-31)
- **Radius lembut terukur (R-11):** `12px` untuk tombol & input, `16px` untuk kartu operasional, panel utama, & modal/drawer.
- **Elevasi ringan bernuansa indigo-lavender (R-12):** Kartu memakai `--shadow-soft` sangat tipis + border `1px` lavender; overlay dialog/drawer/select memakai `--shadow-overlay`.
- **Backdrop-blur terbatas (R-10):** Hanya pada backdrop overlay modal/drawer (`2px`) agar scrolling di ponsel tetap 60fps.
- **Aksesibilitas, `@ui-sdk/react`, & Mobile (R-03, R-32, R-39):** Kontrol interaktif kasir memakai primitif `@ui-sdk/react/*` dengan tap target minimal `44px`, `cursor: pointer`, `focus-visible` kontras tinggi di kedua tema, dan nol horizontal overflow di `375px`.
- **Copywriting (R-02, R-16, R-38):** Nol em dash (`—`) di UI, nol istilah infrastruktur (`Neon`, `Postgres`, `Drizzle`, `RBAC`, `storeId`) di UI, nol data fiktif, serta 3 state wajib (empty dengan CTA, loading informatif, error dengan coba lagi).
