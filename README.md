# EleCircuits — Blueprint Circuit Lab

[English](#english) · [Bahasa Indonesia](#bahasa-indonesia)

---

## English

An interactive web-based schematic editor and circuit simulator for **electronic circuits** and **digital logic**, built for Electrical Engineering students and learners.

**Live App:** https://elecircuits.web.app

### Main Routes & User Flow

- **`/` (Landing Page):** Obsidian-themed landing page featuring a **2-Mode Interactive Test Bench** (*Electronic Circuit* `5–24 V` with `0.5×–2×` speed control and *Logic Circuit* Half Adder), a feature overview for both simulation modes, and a **Sign In / Sign Up** modal supporting Google and Email/Password authentication.
- **`/simulator` (Simulator Workspace):** A lazily loaded full-viewport blueprint canvas (`100dvh`, `#0d0f12` background) protected by an auth gate (`#auth-gate`), complete with a `20 px / 100 px` grid, component palette, property inspector, and built-in analysis instruments.

### Key Features

1. **Electronic Circuit Mode (Real-Time MNA & Transient Solver)**
   - **Sources & Passives:** DC Voltage Source, AC Source, Current Source, Ground, Resistor, Capacitor, Inductor, Potentiometer.
   - **Semiconductors & ICs:** Diode, LED, Zener Diode, NPN Transistor, MOSFET (NMOS), Op-Amp, 7805 Voltage Regulator, Bridge Rectifier, 555 Timer.
   - **Electromechanical, Sensors & Indicators:** DC Motor (animated rotor), Transformer, Relay, Switch, Push-Button, Fuse, Lamp, Buzzer, LDR, NTC Thermistor.
   - **Instruments & Annotations:** Voltmeter, Ammeter, Net Label, and Text Notes.
2. **Logic Circuit Mode**
   - **Inputs & Clock:** Switch, Clock, Constant `0` (Low) and `1` (High).
   - **Logic Gates:** 8 basic gates (`AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, `XNOR`, `Buffer`) plus 3-input `AND3` and `OR3`.
   - **Combinational & Sequential:** 2:1 & 4:1 MUX, Half/Full Adder, 3-to-8 & BCD Decoder, 4-Bit Comparator, 4-Bit ALU, SR/D/JK Flip-Flops, 4-Bit Counter, and 4-Bit Shift Register.
   - **Outputs & Annotations:** Hex 7-Segment Display, LED Bar Graph, Net Label, and Text Notes.
3. **Analysis & Productivity Tools**
   - Proportional current-flow animation along active wires.
   - Oscilloscope & Logic Analyzer, AC Bode Plot, DC Sweep, ΔV Probe, and Thevenin/Norton equivalent calculation.
   - Automatic Truth Table generator and Karnaugh Map (K-Map) view.
   - Custom IC (Subcircuit) support, PNG/SVG schematic export, shareable circuit URLs (`?share=...`), and Cloud Firestore persistence protected per user by `firestore.rules`.

### Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, React Router 7
- **Backend & Auth:** Firebase SDK 13 (Authentication & Cloud Firestore)
- **Testing:** Vitest

### Project Structure

```text
├── index.html
├── firebase.json & firestore.rules   # Firebase Hosting config & per-user security rules
├── DESIGN.md                         # Blueprint UI & schematic design tokens
├── PLAN.md                           # Product & learning-content roadmap
└── src/
    ├── pages/                        # LandingPage (/) and SimulatorPage (/simulator)
    ├── components/
    │   ├── landing/                  # Navbar and HeroBench (Interactive Test Bench)
    │   ├── simulator/                # BlueprintCanvas, Palette, Inspector, Oscilloscope, Modals
    │   ├── auth/                     # AuthForm, AuthModal, AuthGate
    │   └── symbols/                  # Electronic & logic component SVG symbols
    ├── engine/                       # electronicSolver (MNA), logicSolver, subcircuit, symbols
    │   └── __tests__/                # Vitest solver tests
    ├── lib/                          # Firebase init, authService, exportSchematic, shareCircuit
    ├── context/                      # AuthContext & ThemeContext
    ├── styles/                       # blueprint.css, landing.css, simulator.css
    └── types/                        # Circuit and component TypeScript definitions
```

### Local Development, Testing & Deployment

```sh
npm ci
```

*(Optional)* Create `.env.local` if pointing to your own Firebase project (`src/lib/firebase.ts`):

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

```sh
npm run dev         # Start Vite dev server
npm run typecheck   # Run TypeScript type check
npm test            # Run Vitest unit tests
npm run build       # Build production bundle (dist/)
npm run preview     # Preview production build locally
firebase deploy --only hosting --project techtools-electro-lab --non-interactive
```

---

## Bahasa Indonesia

Laboratorium skematik dan simulator rangkaian elektronika serta logika digital interaktif berbasis web untuk mahasiswa Teknik Elektro dan pelajar.

**Live App:** https://elecircuits.web.app

### Halaman & Alur Utama

- **`/` (Landing Page):** Halaman pengenalan bernuansa obsidian dengan **Meja Uji Interaktif 2 Mode** (*Electronic Circuit* `5–24 V` dengan pengatur laju `0.5×–2×` dan *Logic Circuit* Half Adder), ringkasan kemampuan simulator, serta modal **Masuk / Daftar Akun** menggunakan Google atau Email/Password.
- **`/simulator` (Workspace Simulator):** Papan blueprint layar penuh (`100dvh`, latar `#0d0f12`) yang dimuat secara lazy dan dilindungi gerbang login (`#auth-gate`), lengkap dengan grid `20 px / 100 px`, panel komponen, inspektor properti, dan instrumen analisis.

### Fitur Utama

1. **Mode Electronic Circuit (MNA Real-Time & Transien)**
   - **Sumber & Dasar:** Sumber DC, Sumber AC, Sumber Arus, Ground, Resistor, Kapasitor, Induktor, Potensiometer.
   - **Semikonduktor & IC:** Dioda, LED, Dioda Zener, Transistor NPN, MOSFET (NMOS), Op-Amp, Regulator 7805, Bridge Rectifier, Timer 555.
   - **Elektromekanik, Sensor & Indikator:** Motor DC (dengan animasi rotor), Transformator, Relay, Sakelar (`Switch`), Tombol Tekan (`Push-Button`), Sekering (`Fuse`), Lampu, Buzzer, LDR, Thermistor NTC.
   - **Alat Ukur & Anotasi:** Voltmeter, Amperemeter, Net Label, dan Catatan Blok.
2. **Mode Logic Circuit**
   - **Input & Clock:** Switch, Clock, Konstanta `0` (Low) dan `1` (High).
   - **Gerbang Logika:** 8 gerbang dasar (`AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, `XNOR`, `Buffer`) serta gerbang 3-input (`AND3`, `OR3`).
   - **Kombinasional & Sekuensial:** MUX 2:1 & 4:1, Half/Full Adder, Decoder 3-to-8 & BCD, Komparator 4-Bit, ALU 4-Bit, SR/D/JK Flip-Flop, Counter 4-Bit, dan Shift Register 4-Bit.
   - **Output & Anotasi:** 7-Segmen Hex, LED Bar Graph, Net Label, dan Catatan Blok.
3. **Instrumen Analisis & Produktivitas**
   - Animasi aliran arus proporsional pada jalur rangkaian.
   - Osiloskop & Logic Analyzer, Bode Plot AC, DC Sweep, serta Probe ΔV dan perhitungan ekivalen Thevenin/Norton.
   - Generator Tabel Kebenaran otomatis dan Peta Karnaugh.
   - Dukungan Custom IC (Subcircuit), ekspor skematik ke PNG/SVG, tautan berbagi instan (`?share=...`), dan penyimpanan proyek ke Cloud Firestore (terproteksi `firestore.rules` per pengguna).

### Teknologi & Struktur Proyek

- **Frontend:** React 19, TypeScript, Vite 8, React Router 7
- **Backend & Auth:** Firebase SDK 13 (Firebase Authentication & Cloud Firestore)
- **Pengujian:** Vitest

Lihat struktur direktori dan langkah instalasi/deploy pada bagian [English](#english) di atas, serta dokumentasi terkait di [DESIGN.md](DESIGN.md) dan [PLAN.md](PLAN.md).
