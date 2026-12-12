# EleCircuits — Blueprint Circuit Lab

Laboratorium skematik dan simulator rangkaian interaktif berbasis web untuk mahasiswa Teknik Elektro.  
**Live App:** https://elecircuits.web.app

Dibangun dengan **Vite + React 19 + TypeScript (`.tsx`) + React Router + Modular Firebase SDK (Auth & Cloud Firestore)**. Aturan desain terdokumentasi di [DESIGN.md](DESIGN.md).

## Rute & Halaman Utama
- `/`: Landing page obsidian dengan **Meja Uji Interaktif 2 Mode** (*Electronic Circuit* `5–24 V` + laju `0.5×–2×` & *Logic Circuit* Half Adder), ringkasan dua mode papan, dan modal **Masuk / Daftar Akun** (Google & Email/Password).
- `/simulator`: Papan blueprint penuh (`100dvh`) berlatar obsidian `#0d0f12` yang dimuat secara lazy dengan gerbang wajib login (`#auth-gate`), grid `20 px / 100 px`, animasi aliran arus proporsional, osiloskop & logic analyzer, Bode Plot AC, DC Sweep, Probe ΔV & ekivalen Thevenin/Norton, tabel kebenaran + Peta Karnaugh, Custom IC (Subcircuit), ekspor PNG/SVG, tautan berbagi (`?share=...`), dan penyimpanan cloud Firestore.

## Fitur Utama
- **Electronic Circuit (MNA Real-Time & Transien):** Sumber DC/AC/Arus, Resistor, Kapasitor, Induktor, Potensiometer, Motor DC (rotor animasi), LDR, Thermistor NTC, Regulator 7805, Bridge Rectifier, Transformator, Timer 555, Dioda/LED/Zener, NPN, MOSFET, Op-Amp, Relay, Buzzer, Sekering, Voltmeter & Amperemeter.
- **Logic Circuit:** Switch, Clock, Konstanta 0/1, 8 gerbang dasar + 3-input AND/OR, MUX 2:1 & 4:1, Half/Full Adder, Decoder 3-to-8 & BCD, Komparator 4-Bit, ALU 4-Bit, SR/D/JK Flip-Flop, Counter & Shift Register 4-Bit, 7-Segmen Hex, LED Bar Graph, serta Net Label & Catatan Blok.

## Menjalankan, Pengujian & Deploy
- Jalankan server development Vite:
  ```sh
  npm run dev
  ```
- Typecheck TypeScript & jalankan unit test Vitest:
  ```sh
  npm run typecheck
  npm test
  ```
- Bangun bundle produksi (`dist/`) & deploy ke Firebase Hosting (`https://elecircuits.web.app`):
  ```sh
  npm run build
  firebase deploy --only hosting --project techtools-electro-lab --non-interactive
  ```
