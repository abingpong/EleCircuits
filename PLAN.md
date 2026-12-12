# EleCircuits — Rencana Produk & Isi Website

## 1. Positioning
**Teman belajar mahasiswa Teknik Elektro.** Bukan sekadar kalkulator: setiap alat menjelaskan *rumus, langkah, dan alasan* di balik hasilnya, lalu mengajak mencoba soal lain.

**Target:** mahasiswa Teknik Elektro semester 1–4 (Rangkaian Listrik, Elektronika Dasar, Sistem Digital, Dasar Telekomunikasi) + siswa SMK elektro.

**Prinsip produk**
1. Hasil + langkah + penjelasan, bukan angka saja.
2. Satu halaman = satu pekerjaan. Tidak ada fitur dekoratif.
3. Offline-first, tanpa akun, tanpa server (sudah sesuai arsitektur sekarang).
4. Bahasa Indonesia, satuan SI, format angka `id-ID`.
5. Tiap alat bisa dicek terhadap soal kuliah (mode "latihan").

## 2. Isi Website (Peta Konten)

### A. Alat yang sudah ada (6)
Resistor Color Code · Hukum Ohm · Voltage Divider · Resistor LED · Biner↔Desimal · Simulator Gerbang Logika.

### B. Alat baru, per prioritas

| Fase | Modul | Alat | Nilai belajar |
|---|---|---|---|
| **P1** | Dasar Rangkaian | Resistor Seri/Paralel, Daya (P=VI), Hukum Kirchhoff (KVL/KCL, solver 2–3 loop) | Inti mata kuliah Rangkaian Listrik |
| **P1** | Sistem Digital | Konverter Basis (bin/oct/dec/hex), Two's Complement, Tabel Kebenaran dari ekspresi, Penyederhana Boolean / K-Map | Inti Sistem Digital |
| **P1** | Referensi | Tabel awalan SI (m, µ, k, M), kode resistor SMD, simbol komponen, cheatsheet rumus | Dipakai tiap hari |
| **P2** | AC & Sinyal | Reaktansi (XL, XC), Impedansi RLC seri/paralel, Frekuensi resonansi, Konstanta waktu RC/RL (grafik), RMS/Vpp/Vp | Rangkaian AC |
| **P2** | Elektronika | Bias transistor BJT, penguatan op-amp (inverting/non-inverting), filter RC/LC (cutoff + grafik Bode), dioda + resistor pembatas | Elektronika Dasar |
| **P2** | Digital lanjut | Flip-flop (SR/D/JK/T) simulator, counter, 7-segment decoder | Sistem Digital lanjut |
| **P3** | Praktis | Kode warna induktor/kapasitor, ketebalan jejak PCB, kapasitas baterai & runtime, AWG kabel | Praktikum & proyek |
| **P3** | Jaringan/Telko | Subnet IPv4, dBm↔Watt, panjang gelombang↔frekuensi | Telekomunikasi |

### C. Konten belajar (bukan hanya alat)
- **Jalur Belajar**: urutan topik (Ohm → seri/paralel → Kirchhoff → AC …) yang menautkan ke alat dan penjelasan.
- **Halaman "Pahami Rumusnya"** di bawah tiap alat: rumus, satuan, contoh soal bertahap, kesalahan umum.
- **Mode Latihan**: soal acak dengan jawaban yang bisa dicek, plus langkah penyelesaian.
- **Glosarium** istilah (arus, tegangan, impedansi, fan-out, …) Indonesia–Inggris.

### D. Fitur lintas alat (UX)
- Pencarian global + pintasan `/`.
- Favorit, terbaru, populer (sudah ada).
- **Bagikan hasil lewat URL** (parameter query), supaya soal bisa dikirim ke teman/dosen.
- **Salin sebagai teks langkah** & **cetak/PDF** untuk laporan praktikum.
- Tema terang/gelap (sudah ada), ukuran font, kontras tinggi.
- PWA: bisa dipasang & dipakai offline di lab.

## 3. Roadmap

| Tahap | Hasil | Perkiraan |
|---|---|---|
| **0. Fondasi** | Perbaiki `site.js` (null-check), pindahkan metadata alat ke `js/tools-data.js` (satu sumber, dipakai beranda & pencarian), pisahkan logika murni dari DOM, tambah `README`, `package.json` + tes (Vitest/`node:test`) | 2–3 hari |
| **1. Design system** | Terapkan `DESIGN.md`, rapikan token CSS, komponen: Field, ResultCard, StepList, FormulaBlock, ToolHeader | 2 hari |
| **2. P1** | 8–10 alat baru + halaman referensi | 2–3 minggu |
| **3. Belajar** | Jalur Belajar, penjelasan rumus, glosarium, mode latihan | 2 minggu |
| **4. P2** | AC, elektronika, digital lanjut (+ grafik canvas/SVG) | 3–4 minggu |
| **5. PWA & polish** | Manifest, service worker, URL share, cetak, audit aksesibilitas, Lighthouse ≥ 95 | 1 minggu |
| **6. P3 / komunitas** | Alat praktis, jaringan, umpan balik dari mahasiswa | berkelanjutan |

## 4. Arsitektur yang disarankan
- Tetap **vanilla HTML/CSS/JS statis** (cepat, offline, mudah di-hosting di GitHub Pages/Vercel). Pertimbangkan Vite hanya jika jumlah alat > 20.
- `js/core/` (format angka, parse input, satuan SI) → `js/tools/<alat>.js` (rumus murni, tanpa DOM) → UI tipis.
- `tools-data.js` = satu sumber id, nama, kategori, kata kunci, modul, level.
- Setiap alat wajib: tes unit rumus, contoh soal, penjelasan, state error jelas.

## 5. Kategori (disederhanakan)
Kategori sekarang (6, saling tumpang tindih) diganti menjadi **mata kuliah**:
1. Rangkaian Listrik · 2. Elektronika · 3. Sistem Digital · 4. Sinyal & AC · 5. Praktikum & Referensi · 6. Jaringan & Telekomunikasi

## 6. Ukuran keberhasilan
- Pengguna menemukan alat dalam ≤ 2 klik / 1 pencarian.
- Dari buka halaman ke hasil pertama ≤ 15 detik.
- 100% alat punya langkah + penjelasan + contoh.
- Lighthouse: Performance, Accessibility, PWA ≥ 95.
- Tes unit meliputi semua rumus; tidak ada hasil `NaN`/`Infinity` di UI.

## 7. Risiko
| Risiko | Mitigasi |
|---|---|
| Rumus salah → menyesatkan pelajar | Tes dengan soal buku, tampilkan asumsi (mis. "tanpa beban") |
| Fitur terlalu banyak, UI berantakan | Aturan di `DESIGN.md`; tiap alat memakai template yang sama |
| Duplikasi data alat | `tools-data.js` sebagai satu sumber |
| Konten belajar menumpuk tanpa kurasi | Selaraskan dengan silabus mata kuliah |
