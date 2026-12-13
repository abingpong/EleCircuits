# EleCircuits — Rencana Produk & Arsitektur

## 1. Positioning
**Laboratorium skematik dan simulator rangkaian interaktif untuk mahasiswa Teknik Elektro dan SMK elektronika.**  
Setiap eksperimen tidak hanya menampilkan angka akhir, melainkan visualisasi aliran arus, gelombang osiloskop, persamaan Boolean, dan rumus perhitungan di balik perilaku rangkaian.

## 2. Arsitektur Terkini
- **Frontend:** Vite + React 19 + TypeScript (`.tsx`) + React Router (`/` dan `/simulator`) + PWA (`manifest.webmanifest` + Service Worker `sw.js`).
- **Solver Modular (`src/engine/`):**
  - `electronic/` (`helpers.ts`, `mnaSolver.ts`, `bode.ts`, `dcSweep.ts`, `thevenin.ts`, dengan barrel `electronicSolver.ts`): Modified Nodal Analysis real-time & transien, Bode Plot AC, DC Sweep, dan ekivalen Thevenin/Norton.
  - `logicSolver.ts`: Evaluasi gerbang kombinasional, komponen sekuensial (Flip-Flop, Counter, Shift Register), Tabel Kebenaran, dan Peta Karnaugh SOP.
  - `logicSynthesizer.ts`: Konverter ekspresi Boolean (`A*B + !C`, `A'B + AB'`, operator K-Map Unicode) menjadi rangkaian gerbang logika terstruktur di grid 20 px.
  - `subcircuit.ts`: Pembungkusan komponen menjadi Custom IC + sinkronisasi cloud.
  - `accessTier.ts`: Pengaturan akses bertingkat antara **Mode Tamu** (komponen dasar) dan **Akun Terautentikasi** (seluruh komponen lanjutan, Custom IC, dan penyimpanan cloud).
- **Cloud & Berbagi (`src/lib/`):**
  - Firebase Auth (Google Sign-In, Email/Password, Reset Kata Sandi) & Cloud Firestore (`users/{uid}/circuits`, `users/{uid}/customICs`).
  - `shareCircuit.ts`: Tautan berbagi terkompresi (`z1.` `deflate-raw`) dan ekspor/impor file `.json`.
  - `exportSchematic.ts`: Ekspor PNG (2×), SVG, dan integrasi Laporan Praktikum siap cetak/PDF.

## 3. Fitur yang Telah Tersedia
1. **Mode Tamu + Tier Akses Login:** Pengunjung dapat langsung mencoba papan simulator dan membuka tautan berbagi dengan komponen inti, atau masuk akun gratis untuk membuka seluruh 30+ komponen per mode dan sinkronisasi cloud.
2. **Draft Auto-Save Lokal + Cloud Update:** Perubahan papan disimpan otomatis ke `localStorage` beserta peringatan sebelum menutup tab, dan proyek cloud dapat diperbarui langsung (timpa proyek aktif) atau disimpan sebagai salinan baru.
3. **UX Drafting CAD:** Pencarian palet (`/`), drag-and-drop komponen ke posisi grid, highlight satu node/net saat hover, multi-seleksi marquee (`Shift+Seret`), pinch-to-zoom sentuh 2 jari, dan modal panduan pintasan (`?`).
4. **Instrumen Analisis Lengkap:** Osiloskop 2-kanal (CH1 & CH2) + trace arus + cursor `Δt`/`ΔV` + statistik `Vpp`/`Vrms`/`Vavg`, Bode Plot AC, DC Sweep, Probe `ΔV`/Thevenin/Norton, serta kartu **Rumus & Penjelasan** kontekstual.
5. **Sintesis & Laporan:** Generator rangkaian gerbang otomatis dari ekspresi Boolean/SOP K-Map dan penyusun **Laporan Praktikum (PDF)** lengkap dengan skematik, BOM, hasil pengukuran, dan tabel kebenaran.

## 4. Pengembangan Lanjutan
- Penambahan pustaka komponen daya & mikrokontroler sederhana (mis. komparator jendela, driver H-Bridge).
- Perluasan test coverage untuk komponen UI kritis dan regression test solver lanjutan.
