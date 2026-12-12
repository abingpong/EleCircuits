# Design System Specification (`DESIGN.md`)

> Sistem desain terpadu EleCircuits untuk **seluruh aplikasi** (`/` dan `/simulator`), menggunakan palet obsidian `#0d0f12` dengan aksen fisika elektro (`#38bdf8` arus, `#34d399` HIGH, `#f59e0b` tegangan) serta mode terang `#fafafa`.

## 1. Arah Estetika & Prinsip Konsistensi
- **Konsep Visual:** *Obsidian Blueprint Lab* — memadukan atmosfer obsidian bersih (`#0d0f12` / `#15181d` / `#07080a`) dengan tombol pill kontras tinggi (`#f4f4f5` pada gelap, `#0d0f12` pada terang), tanpa elemen berlebih dari referensi `dotmd.id` (tanpa strip promo atas, tanpa 4 kartu miring dekoratif, tanpa prompt bar AI, tanpa coral/italic-serif formula).
- **Keterpaduan Halaman:** Baik `index.html` maupun `simulator.html` berbagi latar utama `#0d0f12`, panel `#15181d`, inset `#090b0e` / `#07080a`, border `rgba(255, 255, 255, 0.08)`, dan warna sinyal kelistrikan yang konsisten.
- **Signature Move:** **Meja Uji Interaktif 2 Mode** di bagian utama `index.html` (*Electronic Circuit* ↔ *Logic Circuit* Half Adder) lengkap dengan grid pola SVG dan kontrol klik langsung sebelum membuka papan simulator penuh.

## 2. Color Palette Terpadu (`index.html` & `simulator.html`)
| Peran | Mode Gelap (Default) | Mode Terang (`data-theme="light"`) | Penggunaan |
|---|---|---|---|
| Kanvas / Latar Utama | `#0d0f12` | `#fafafa` | Latar halaman landing & kanvas blueprint simulator |
| Panel / Surface | `#15181d` | `#ffffff` | Kartu, toolbar atas, palet kiri, inspektor kanan, modal, auth gate |
| Inset / Deep Surface | `#07080a` / `#090b0e` | `#f4f4f5` | Stage SVG, card spesifikasi, footer |
| Grid Blueprint (`20px / 100px`) | `#171b22` / `#242934` | `#eceef1` / `#d4d4d8` | Garis kotak-kotak kanvas simulator |
| Teks Utama / Sekunder | `#f4f4f5` / `#a1a1aa` | `#0d0f12` / `#52525b` | Kontras AA/AAA di semua komponen |
| Aksen Utama / CTA | `#f4f4f5` (teks `#0d0f12`) | `#0d0f12` (teks `#fafafa`) | Tombol utama pill & tab mode aktif |
| Aksen Sinyal Elektro | `#38bdf8` (Arus), `#34d399` (`HIGH`), `#f59e0b` (Tegangan) | `#0284c7`, `#059669`, `#d97706` | Partikel arus, kabel logika aktif, pendaran LED/lampu |
| Danger (`Keluar` / `Hapus`) | `#f87171` (hover `#dc2626` + `#fff`) | `#dc2626` (hover `#dc2626` + `#fff`) | Memenuhi rasio kontras WCAG AA `≥ 4.5:1` |

## 3. Tipografi
- **UI & Body:** `"Plus Jakarta Sans"` (`assets/fonts/plusjakartasans.woff2`)
- **Heading Simulator:** `"Space Grotesk"` (`assets/fonts/spacegrotesk.woff2`)
- **Monospace / Nilai & Satuan:** `"JetBrains Mono"` (`assets/fonts/jetbrainsmono.woff2`, `tabular-nums`)

## 4. Arsitektur Autentikasi & Cloud
- **Gerbang Login Wajib (`simulator.html`):** Seluruh akses ke papan simulator melewati `#auth-gate` (Google Sign-In & Email/Password via Firebase Auth pada proyek `techtools-electro-lab`).
- **Tautan Terproteksi (`index.html`):** Elemen dengan `[data-requires-auth]` mencegat pengunjung yang belum login untuk masuk lewat `#auth-modal`, lalu meneruskan langsung ke preset/mode tujuan begitu login berhasil.
- **Penyimpanan Cloud:** Rangkaian disimpan per akun di Cloud Firestore (`users/{uid}/circuits/{circuitId}`) pada region `asia-southeast2` (Jakarta) dengan validasi ketat di `firestore.rules`.
