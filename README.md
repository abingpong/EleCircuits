# EleCircuits

[English](#english) | [Bahasa Indonesia](#bahasa-indonesia)

## English

EleCircuits is a web schematic editor and circuit simulator for electronic circuits and digital logic. I built it for Electrical Engineering students who want to test circuits directly in the browser without installing heavy desktop tools.

Live app: https://elecircuits.web.app

### Pages and flow

- `/` is the landing page. It has an interactive test bench with two modes (an electronic circuit running at 5 to 24 V with 0.5x to 2x playback speed, and a digital logic Half Adder), a summary of both modes, and a sign in modal for Google or Email and Password accounts.
- `/simulator` loads the full screen blueprint workspace (`#0d0f12`) behind an auth gate (`#auth-gate`). It includes a 20 px and 100 px grid, a component palette, a property inspector, and built in analysis panels.

### What you can simulate

In Electronic Circuit mode, the modified nodal analysis solver runs live and transient simulations with DC, AC, and current sources, ground, resistors, capacitors, inductors, and potentiometers. It also includes diodes, LEDs, Zener diodes, NPN transistors, NMOS MOSFETs, op amps, a 7805 voltage regulator, a bridge rectifier, and a 555 timer. For electromechanical and sensor circuits, you get a DC motor with a spinning rotor, a transformer, a relay, switches, push buttons, fuses, lamps, buzzers, LDRs, NTC thermistors, voltmeters, ammeters, net labels, and text notes.

In Logic Circuit mode, you can place switches, clocks, and constant `0` or `1` inputs, then wire them through 8 standard gates (`AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, `XNOR`, `Buffer`) as well as `AND3` and `OR3`. Larger blocks cover 2:1 and 4:1 multiplexers, Half and Full Adders, 3 to 8 and BCD decoders, 4 bit comparators, a 4 bit ALU, SR, D, and JK flip flops, a 4 bit counter, a 4 bit shift register, a hex 7 segment display, and an LED bar graph.

### Analysis and workspace tools

- Animated current flow along active wires proportional to current magnitude.
- Oscilloscope, Logic Analyzer, AC Bode Plot, DC Sweep, differential voltage probe, and Thevenin or Norton equivalents.
- Automatic truth table generator and Karnaugh map viewer.
- Custom IC subcircuits, PNG and SVG export, shareable circuit links (`?share=...`), and cloud saving in Cloud Firestore protected per account by `firestore.rules`.

### Tech stack and structure

Built with React 19, TypeScript, Vite 8, React Router 7, Firebase 13 (Authentication and Cloud Firestore), and Vitest.

```text
├── index.html
├── firebase.json & firestore.rules
├── DESIGN.md
├── PLAN.md
└── src/
    ├── pages/          # LandingPage (/) and SimulatorPage (/simulator)
    ├── components/     # landing, simulator, auth, and symbols components
    ├── engine/         # electronicSolver, logicSolver, subcircuit, symbols, and __tests__
    ├── lib/            # firebase, authService, exportSchematic, shareCircuit
    ├── context/        # AuthContext and ThemeContext
    ├── styles/         # blueprint.css, landing.css, simulator.css
    └── types/          # circuit.ts
```

### Local setup and deployment

Install dependencies with `npm ci`. If you want to connect your own Firebase project instead of the default config in `src/lib/firebase.ts`, add `.env.local`:

```dotenv
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

Useful commands:

```sh
npm run dev
npm run typecheck
npm test
npm run build
npm run preview
firebase deploy --only hosting --project techtools-electro-lab --non-interactive
```

Related docs: [DESIGN.md](DESIGN.md) and [PLAN.md](PLAN.md).

---

## Bahasa Indonesia

EleCircuits adalah editor skematik dan simulator rangkaian elektronika serta logika digital berbasis web. Aplikasi ini dibuat untuk mahasiswa Teknik Elektro dan pelajar yang ingin menguji rangkaian langsung di browser tanpa memasang software desktop yang berat.

Alamat aplikasi: https://elecircuits.web.app

### Halaman utama

- `/` berisi halaman pengenalan dengan meja uji interaktif dua mode (rangkaian elektronik 5 sampai 24 V dengan kecepatan simulasi 0.5x sampai 2x, serta rangkaian logika Half Adder), ringkasan fitur, dan modal masuk atau daftar akun memakai Google maupun Email dan Password.
- `/simulator` memuat kanvas blueprint layar penuh (`#0d0f12`) di balik gerbang login (`#auth-gate`), lengkap dengan grid 20 px dan 100 px, daftar komponen, panel properti, dan instrumen analisis.

### Komponen yang tersedia

Pada mode Electronic Circuit, solver MNA berjalan secara langsung dan transien untuk sumber DC, AC, sumber arus, ground, resistor, kapasitor, induktor, dan potensiometer. Tersedia juga dioda, LED, dioda Zener, transistor NPN, MOSFET NMOS, op amp, regulator 7805, bridge rectifier, dan timer 555. Untuk rangkaian elektromekanik dan sensor, ada motor DC dengan animasi rotor, transformator, relay, sakelar, tombol tekan, sekering, lampu, buzzer, LDR, thermistor NTC, voltmeter, amperemeter, net label, serta catatan.

Pada mode Logic Circuit, Anda bisa memakai switch, clock, konstanta `0` atau `1`, lalu menghubungkannya ke 8 gerbang dasar (`AND`, `OR`, `NOT`, `NAND`, `NOR`, `XOR`, `XNOR`, `Buffer`) serta gerbang 3 input (`AND3`, `OR3`). Blok lanjutan mencakup multiplexer 2:1 dan 4:1, Half dan Full Adder, decoder 3 ke 8 dan BCD, komparator 4 bit, ALU 4 bit, flip flop SR, D, dan JK, counter 4 bit, shift register 4 bit, 7 segmen hex, dan LED bar graph.

### Alat analisis dan penyimpanan

- Animasi aliran arus di kabel yang kecepatannya mengikuti besar arus.
- Osiloskop, Logic Analyzer, Bode Plot AC, DC Sweep, probe beda tegangan, serta perhitungan ekivalen Thevenin dan Norton.
- Generator tabel kebenaran otomatis dan Peta Karnaugh.
- Dukungan Custom IC (subcircuit), ekspor PNG dan SVG, tautan berbagi rangkaian (`?share=...`), dan penyimpanan proyek di Cloud Firestore yang dijaga per akun oleh `firestore.rules`.

### Menjalankan secara lokal

Instal dependensi dengan `npm ci`. Jika ingin memakai proyek Firebase sendiri selain bawaan `src/lib/firebase.ts`, buat `.env.local` berisi variabel `VITE_FIREBASE_*` seperti pada bagian English di atas, lalu jalankan:

```sh
npm run dev
npm run typecheck
npm test
npm run build
```

Dokumentasi desain dan rencana materi belajar ada di [DESIGN.md](DESIGN.md) dan [PLAN.md](PLAN.md).
