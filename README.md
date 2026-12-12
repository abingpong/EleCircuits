# EleCircuits — Blueprint Circuit Lab

Laboratorium skematik dan simulator rangkaian elektronika serta logika digital interaktif berbasis web untuk mahasiswa Teknik Elektro dan pelajar.

**Live App:** https://elecircuits.web.app

---

## Halaman & Alur Utama

- **`/` (Landing Page):** Halaman pengenalan bernuansa obsidian dengan **Meja Uji Interaktif 2 Mode** (*Electronic Circuit* `5–24 V` dengan pengatur laju `0.5×–2×` dan *Logic Circuit* Half Adder), ringkasan kemampuan simulator, serta modal **Masuk / Daftar Akun** menggunakan Google atau Email/Password.
- **`/simulator` (Workspace Simulator):** Papan blueprint layar penuh (`100dvh`, latar `#0d0f12`) yang dimuat secara lazy dan dilindungi gerbang login (`#auth-gate`), lengkap dengan grid `20 px / 100 px`, panel komponen, inspektor properti, dan instrumen analisis.

---

## Fitur Utama

### 1. Mode Electronic Circuit (MNA Real-Time & Transien)
- **Sumber & Dasar:** Sumber DC, Sumber AC, Sumber Arus, Ground, Resistor, Kapasitor, Induktor, Potensiometer.
- **Semikonduktor & IC:** Dioda, LED, Dioda Zener, Transistor NPN, MOSFET (NMOS), Op-Amp, Regulator 7805, Bridge Rectifier, Timer 555.
- **Elektromekanik, Sensor & Indikator:** Motor DC (dengan animasi rotor), Transformator, Relay, Sakelar (`Switch`), Tombol Tekan (`Push-Button`), Sekering (`Fuse`), Lampu, Buzzer, LDR, Thermistor NTC.
- **Alat Ukur & Anotasi:** Voltmeter, Amperemeter, Net Label, dan Catatan Blok.

### 2. Mode Logic Circuit
- **Input & Clock:** Switch, Clock, Konstanta `0` (Low) dan `1` (High).
- **Gerbang Logika:** 8 gerbang dasar (`AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, `XNOR`, `Buffer`) serta gerbang 3-input (`AND3`, `OR3`).
- **Kombinasional & Sekuensial:** MUX 2:1 & 4:1, Half/Full Adder, Decoder 3-to-8 & BCD, Komparator 4-Bit, ALU 4-Bit, SR/D/JK Flip-Flop, Counter 4-Bit, dan Shift Register 4-Bit.
- **Output & Anotasi:** 7-Segmen Hex, LED Bar Graph, Net Label, dan Catatan Blok.

### 3. Instrumen Analisis & Produktivitas
- **Visualisasi Aliran Arus:** Animasi aliran arus proporsional pada jalur rangkaian.
- **Instrumen Pengujian:** Osiloskop & Logic Analyzer, Bode Plot AC, DC Sweep, serta Probe ΔV dan perhitungan ekivalen Thevenin/Norton.
- **Analisis Digital:** Generator Tabel Kebenaran otomatis dan Peta Karnaugh.
- **Subcircuit & Berbagi:** Dukungan Custom IC (Subcircuit), ekspor skematik ke PNG/SVG, tautan berbagi instan (`?share=...`), dan penyimpanan proyek ke Cloud Firestore (terproteksi `firestore.rules` per pengguna).

---

## Teknologi

- **Frontend:** React 19, TypeScript, Vite 8, React Router 7
- **Backend & Auth:** Firebase SDK 13 (Firebase Authentication & Cloud Firestore)
- **Pengujian:** Vitest

---

## Struktur Proyek

```text
├── index.html
├── firebase.json & firestore.rules   # Konfigurasi Firebase Hosting & aturan akses per user
├── DESIGN.md                         # Panduan sistem desain blueprint & token UI
├── PLAN.md                           # Rencana produk dan pengembangan materi belajar
└── src/
    ├── pages/                        # LandingPage (/) dan SimulatorPage (/simulator)
    ├── components/
    │   ├── landing/                  # Navbar dan HeroBench (Meja Uji Interaktif)
    │   ├── simulator/                # BlueprintCanvas, Palette, Inspector, Oscilloscope, Modals
    │   ├── auth/                     # AuthForm, AuthModal, AuthGate
    │   └── symbols/                  # Render simbol komponen elektronik & logika
    ├── engine/                       # Solver MNA (electronicSolver), logicSolver, subcircuit, symbols
    │   └── __tests__/                # Unit test solver elektronika & logika
    ├── lib/                          # Firebase init, authService, exportSchematic, shareCircuit
    ├── context/                      # AuthContext & ThemeContext
    ├── styles/                       # blueprint.css, landing.css, simulator.css
    └── types/                        # Definisi tipe rangkaian & komponen
```

---

## Menjalankan Secara Lokal, Pengujian & Deploy

1. **Instal dependensi:**
   ```sh
   npm ci
   ```
2. **Konfigurasi environment (opsional untuk proyek Firebase sendiri):**
   Buat file `.env.local` bila ingin mengganti proyek Firebase bawaan (`src/lib/firebase.ts`):
   ```dotenv
   VITE_FIREBASE_API_KEY=
   VITE_FIREBASE_AUTH_DOMAIN=
   VITE_FIREBASE_PROJECT_ID=
   VITE_FIREBASE_STORAGE_BUCKET=
   VITE_FIREBASE_MESSAGING_SENDER_ID=
   VITE_FIREBASE_APP_ID=
   ```
3. **Jalankan server development:**
   ```sh
   npm run dev
   ```
4. **Periksa tipe TypeScript & jalankan unit test:**
   ```sh
   npm run typecheck
   npm test
   ```
5. **Build produksi & deploy ke Firebase Hosting (`https://elecircuits.web.app`):**
   ```sh
   npm run build
   npm run preview
   firebase deploy --only hosting --project techtools-electro-lab --non-interactive
   ```

---

## Dokumentasi Terkait

- [DESIGN.md](DESIGN.md) — Standar desain antarmuka dan skematik EleCircuits
- [PLAN.md](PLAN.md) — Peta konten belajar dan rencana pengembangan fitur
