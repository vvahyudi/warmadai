# DESIGN.md: Warmadai (POS & Buku Kas Warung Madura 24 Jam)

## Identitas & Arah Desain
- **Nama Produk:** Warmadai
- **Wordmark / Logo (R-23):** Wordmark tipografis `WARMADAI` (tegas, tanpa ilustrasi generik)
- **Karakter Visual:** Buku Kas Warung Modern: tegas, hangat, padat data, dan cepat dipindai dalam operasional 24 jam (shift pagi-sore maupun malam-subuh).
- **Design Read:** Reading this as: 24-hour operational POS and profit-sharing accounting app for Warung Madura keepers and owners, in a warm modern ledger style, dial ENERGY 1 / RHYTHM 1 / MOTION 1.

## Three Dials
- **Dial:** `ENERGY 1 / RHYTHM 1 / MOTION 1`
- **ENERGY 1 (Calm):** Permukaan datar dan rapi agar penjaga dan juragan fokus pada angka Rupiah, stok, dan tombol transaksi tanpa gangguan visual.
- **RHYTHM 1 (Uniform & Predictable):** Pola grid Quick-Pad dan tabel buku besar konsisten di seluruh modul agar memori otot kasir terbentuk cepat.
- **MOTION 1 (Hover & Active States Only):** Hanya umpan balik tekan/hover instan dan transisi modal ringan; seluruh gerak non-esensial berhenti di `prefers-reduced-motion: reduce`.

## Palet Warna (2 Core + 1 Accent, Terverifikasi WCAG AA >= 4.5:1)
Setiap pasangan teks-latar telah diverifikasi dengan `contrast-check.py` (semua >= 6.10:1).

### Tema Siang (Light: Shift Pagi-Sore)
- `--bg-canvas`: `#FAF8F4` (Kertas buku kas hangat, mengurangi silau monitor siang hari)
- `--bg-surface`: `#FFFFFF` (Kartu data dan panel transaksi)
- `--bg-subtle`: `#F2EEE6` (Header tabel, bar pemisah, chip kategori)
- `--border-default`: `#D8D1C5` (Garis pembatas buku kas tegas >= 3:1 untuk kontrol aktif)
- `--ink-primary`: `#1A1714` (16.83:1 di canvas, 17.85:1 di surface)
- `--ink-muted`: `#575049` (7.47:1 di canvas, 7.93:1 di surface)
- `--brand-primary`: `#9F1D22` (Marun Bata Madura: identitas produk & aksi utama, 7.86:1 dengan putih)
- `--brand-primary-hover`: `#81161A`
- `--accent-profit`: `#15653B` (Hijau Zamrud Tua: satu aksen fungsional khusus kas masuk, laba positif, & konfirmasi bayar, 7.10:1 dengan putih)
- `--semantic-warn`: `#8A4B06` (Amber Tua: peringatan kasbon, H-90 kontrak, & stok menipis, 6.41:1 di canvas)
- `--semantic-warn-bg`: `#FEF3C7` (6.10:1 dengan `#8A4B06`)

### Tema Shift Malam (Dark: Shift Malam-Subuh 22.00-06.00)
- `--bg-canvas`: `#141311` (Arang hangat, ramah mata kasir dini hari)
- `--bg-surface`: `#1E1C19` (Permukaan kartu dan panel kasir)
- `--bg-subtle`: `#2A2723` (Header tabel & kontrol sekunder)
- `--border-default`: `#433E38`
- `--ink-primary`: `#F5F2EB` (16.61:1 di canvas, 15.20:1 di surface)
- `--ink-muted`: `#B5AEA4` (8.45:1 di canvas, 7.73:1 di surface)
- `--brand-primary`: `#B91C1C` (Tombol solid dengan teks putih, 6.47:1)
- `--brand-primary-text`: `#F87171` (Teks/link marun terang di latar gelap, 6.15:1)
- `--accent-profit`: `#15803D` (Tombol solid kas masuk/checkout dengan teks putih, 5.02:1)
- `--accent-profit-text`: `#4ADE80` (Teks kas masuk & badge positif di latar gelap 9.76:1 / tint gelap 8.35:1)
- `--semantic-warn`: `#FBBF24` (Peringatan di latar gelap, 10.18:1)

## Tipografi (Self-Hosted `@fontsource` untuk Offline-First)
- **Sans UI:** `Plus Jakarta Sans` (karakter ramah, tegas, sangat terbaca untuk label bahasa Indonesia di layar kasir kecil maupun dashboard Juragan).
- **Mono Numerik:** `JetBrains Mono` dengan `font-variant-numeric: tabular-nums` khusus untuk nominal Rupiah, kuantitas stok, kode nota, dan selisih akuntansi agar kolom angka selalu lurus vertikal.

## Keputusan Komponen & Alasan (R-31)
- **Radius terukur (R-11):** `8px` untuk tombol & input, `10px` untuk kartu operasional, `12px` untuk modal, tanpa pill menyeluruh.
- **Elevasi hemat (R-12):** Kartu duduk datar dengan border `1px`; hanya modal (`createPortal`) dan bottom sheet kasir mobile yang memakai shadow elevasi agar hierarki overlay jelas.
- **Backdrop-blur terbatas (R-10):** Hanya dipakai pada backdrop overlay modal (maks 1 elemen), tidak di topbar atau sel tabel.
- **Modal form kompleks:** Layout landscape 16:9 (`max-w-4xl lg:max-w-5xl max-h-[90vh]`) dengan header & footer `shrink-0` agar tombol simpan selalu terlihat.
- **Aksesibilitas & Mobile (R-03, R-32, R-39):** Tap target minimal `44px` (`56px` untuk Quick-Pad kasir), `cursor: pointer` di base layer untuk semua kontrol aktif, `focus-visible:ring-2` kontras tinggi di kedua tema, dan nol horizontal overflow di `375px`.
- **Copywriting (R-02, R-16, R-38):** Nol em dash (`—`), nol istilah infrastruktur (`Neon`, `Postgres`, `RBAC`, `storeId`) di UI, nol data/statistik fiktif, dan 3 state wajib (empty dengan CTA, loading informatif, error dengan aksi coba lagi).
