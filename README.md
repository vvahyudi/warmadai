# Warmadai

Aplikasi web full-stack **Point of Sale (POS) & Manajemen Keuangan khusus Toko Kelontong Warung Madura (24 Jam)** dengan akuntansi bagi hasil (*paron*), buku besar multi-dompet, katalog multi-satuan (*auto-break stock*), opname multi-satuan, serta wizard Tutup Buku & Rollover Modal otomatis.

## Tech Stack

- **Runtime & Package Manager:** Bun
- **Full-Stack Web:** TanStack Start, TanStack Router, TanStack Query, TanStack Table v9, Zod v4
- **UI & Gaya:** Tailwind CSS v4, `lucide-react`, self-hosted `@fontsource/plus-jakarta-sans` & `@fontsource/jetbrains-mono` (Tema Siang & Shift Malam)
- **Database:** Drizzle ORM + Neon PostgreSQL (`@neondatabase/serverless`)
- **Offline & Dokumen:** IndexedDB (`idb`) untuk antrean transaksi offline kasir, `jsPDF` + `jspdf-autotable` (lazy-loaded) untuk Berita Acara Tutup Buku PDF
- **Deploy & Linter:** Cloudflare Workers (`wrangler.jsonc`), Biome

## Menjalankan Secara Lokal

1. Salin `.env.example` menjadi `.env`, lalu isi `DATABASE_URL` dan `SESSION_SECRET`.
2. Pasang dependensi dan dorong skema + data awal:

```bash
bun install
bun run db:push
bun run db:seed
```

3. Jalankan server pengembangan di `http://localhost:3000`:

```bash
bun run dev
```

## Perintah Penting

```bash
bun test               # Jalankan automated test suite mesin akuntansi & UOM
bun run check          # Biome lint & format check
bun run typecheck      # TypeScript strict check
bun run build          # Build produksi (Client + Cloudflare Workers SSR)
bun run db:push        # Dorong skema Drizzle (30 tabel) ke database
bun run db:seed        # Isi katalog, 4 dompet, kontrak sewa, dan akun PIN awal
```

## Struktur Utama

- `src/domain/` - Logika murni akuntansi, multi-UOM, *auto-break stock*, HPP, amortisasi sewa, dan rekonsiliasi Dual-View (nol dependensi React/DB).
- `src/db/` - Skema 30 tabel Drizzle (`schema.ts`), koneksi stateless per-request (`index.ts`), dan seed (`seed.ts`).
- `src/server/` - Autentikasi PIN 6 digit (PBKDF2 Web Crypto + HMAC-SHA256 cookie + rate limit), layanan domain (`services/`), dan server functions (`fn/`).
- `src/routes/_kasir/` - Mode Kasir 24 Jam (`/kasir`, `/kasir/cepat`, `/kasir/kasbon`, `/kasir/shift`).
- `src/routes/_juragan/` - Mode Juragan (`/juragan`, `/juragan/dompet`, `/juragan/katalog`, `/juragan/kulakan`, `/juragan/utang-piutang`, `/juragan/kontrak`, `/juragan/opname`, `/juragan/tutup-buku`, `/juragan/pengaturan`).
- `tests/domain/` - Automated test suite untuk *Zero-Diff Sanity Check*, *Add-Back Bon Penjaga*, pemisahan *Shrinkage*, *Rollover Modal*, dan *Auto-Break Stock*.
