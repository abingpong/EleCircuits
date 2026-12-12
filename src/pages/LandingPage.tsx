import { useEffect, useState, type MouseEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { AuthModal } from "../components/auth/AuthModal";
import { HeroBench } from "../components/landing/HeroBench";
import { Navbar } from "../components/landing/Navbar";

export function LandingPage() {
  const { user, displayName } = useAuth();
  const navigate = useNavigate();

  const [modalOpen, setModalOpen] = useState(false);
  const [modalContext, setModalContext] = useState("");
  const [pendingPath, setPendingPath] = useState("");

  useEffect(() => {
    document.body.className = "landing-page";
    document.title = "EleCircuits — Papan Simulasi Elektronika & Logika Digital";
  }, []);

  function openProtected(path: string) {
    if (user) {
      navigate(path);
      return;
    }
    setPendingPath(path);
    setModalContext("Silakan masuk atau daftar akun terlebih dahulu sebelum membuka papan simulasi.");
    setModalOpen(true);
  }

  function handleProtectedClick(path: string) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      event.preventDefault();
      openProtected(path);
    };
  }

  function openAccountModal() {
    setPendingPath("");
    setModalContext("");
    setModalOpen(true);
  }

  function openSignInToSimulator() {
    setPendingPath("/simulator");
    setModalContext("");
    setModalOpen(true);
  }

  return (
    <>
      <a className="skip-link" href="#main">
        Lewati ke konten
      </a>

      <Navbar onOpenAuth={openAccountModal} onProtectedNav={openProtected} />

      <main id="main">
        {/* Hero Obsidian + Live Dual-Mode Interactive Bench */}
        <section className="ld-hero" aria-labelledby="hero-title">
          <div className="ld-container ld-hero-inner">
            <div className="ld-hero-head">
              <h1 id="hero-title">
                Rakit rangkaian elektro.
                <br />
                <span className="ld-title-accent">Lihat arusnya berjalan.</span>
              </h1>
              <p className="ld-hero-sub">
                Papan simulasi blueprint online untuk Electronic Circuit dan Logic Circuit. Susun
                simbol, ubah nilai komponen, uji aliran arus, dan simpan rangkaian langsung di
                akunmu.
              </p>
              <div className="ld-hero-actions">
                <a
                  className="ld-pill-cta ld-pill-lg"
                  href="/simulator"
                  onClick={handleProtectedClick("/simulator")}
                >
                  Mulai Simulasi →
                </a>
                <button
                  className="ld-pill-outline"
                  type="button"
                  id="hero-signin-link"
                  onClick={openSignInToSimulator}
                >
                  {user ? `Akun: ${displayName}` : "Masuk / Daftar Akun"}
                </button>
              </div>
            </div>

            <HeroBench onProtectedNav={openProtected} />
          </div>
        </section>

        {/* Ringkasan Dua Mode + Template Cepat (Ringkas) */}
        <section id="mode-papan" className="ld-section ld-section-border" aria-labelledby="modes-title">
          <div className="ld-container">
            <div className="ld-sec-head">
              <div>
                <h2 id="modes-title">Dua Mode Papan &amp; Template Cepat</h2>
                <p>
                  Pilih ruang kerja Electronic Circuit atau Logic Circuit, lalu langsung coba
                  template praktikum setelah masuk akun.
                </p>
              </div>
              <a
                className="ld-pill-outline"
                href="/simulator"
                onClick={handleProtectedClick("/simulator")}
              >
                Buka Papan Kosong
              </a>
            </div>

            <div className="ld-modes-grid">
              <article className="ld-card ld-mode-card">
                <div className="ld-card-top">
                  <h3>Electronic Circuit</h3>
                  <span className="ld-tpl-tag is-elec">DC &amp; ANALOG</span>
                </div>
                <p>
                  Simulasi MNA real-time dengan kecepatan aliran arus yang berbeda antara arus kecil
                  dan arus besar.
                </p>
                <div className="ld-parts-strip">
                  Sumber DC &amp; AC · Resistor · Potensiometer · Kapasitor · Induktor · Zener · NPN
                  · MOSFET · Op-Amp · Relay · Buzzer · Push Button · Meter
                </div>
                <div className="ld-quick-presets" aria-label="Template cepat elektronika">
                  <a
                    className="ld-quick-chip"
                    href="/simulator?mode=electronic&preset=led-basic"
                    onClick={handleProtectedClick("/simulator?mode=electronic&preset=led-basic")}
                  >
                    LED + Resistor 330 Ω
                  </a>
                  <a
                    className="ld-quick-chip"
                    href="/simulator?mode=electronic&preset=pot-divider-meter"
                    onClick={handleProtectedClick(
                      "/simulator?mode=electronic&preset=pot-divider-meter"
                    )}
                  >
                    Potensiometer + Meter
                  </a>
                  <a
                    className="ld-quick-chip"
                    href="/simulator?mode=electronic&preset=rl-inductor"
                    onClick={handleProtectedClick("/simulator?mode=electronic&preset=rl-inductor")}
                  >
                    Rangkaian RL &amp; RC
                  </a>
                </div>
                <a
                  className="ld-tpl-go"
                  href="/simulator?mode=electronic"
                  onClick={handleProtectedClick("/simulator?mode=electronic")}
                >
                  Buka Electronic Circuit →
                </a>
              </article>

              <article className="ld-card ld-mode-card">
                <div className="ld-card-top">
                  <h3>Logic Circuit</h3>
                  <span className="ld-tpl-tag is-logic">DIGITAL &amp; BOOLEAN</span>
                </div>
                <p>
                  Evaluasi gerbang 2/3-input, blok digital, Clock berdenyut, dan tampilan 7-Segmen
                  Hex secara langsung.
                </p>
                <div className="ld-parts-strip">
                  Switch · Clock · Gerbang Dasar · MUX 2:1 &amp; 4:1 · Half &amp; Full Adder ·
                  Dekoder BCD · SR/D/JK Flip-Flop · Counter &amp; Shift Reg 4-Bit · 7-Segmen Hex
                </div>
                <div className="ld-quick-presets" aria-label="Template cepat logika digital">
                  <a
                    className="ld-quick-chip"
                    href="/simulator?mode=logic&preset=half-adder"
                    onClick={handleProtectedClick("/simulator?mode=logic&preset=half-adder")}
                  >
                    Half Adder 1-Bit
                  </a>
                  <a
                    className="ld-quick-chip"
                    href="/simulator?mode=logic&preset=mux-selector"
                    onClick={handleProtectedClick("/simulator?mode=logic&preset=mux-selector")}
                  >
                    Selektor MUX 2:1
                  </a>
                  <a
                    className="ld-quick-chip"
                    href="/simulator?mode=logic&preset=gated-clock"
                    onClick={handleProtectedClick("/simulator?mode=logic&preset=gated-clock")}
                  >
                    Clock Terkendali
                  </a>
                </div>
                <a
                  className="ld-tpl-go"
                  href="/simulator?mode=logic"
                  onClick={handleProtectedClick("/simulator?mode=logic")}
                >
                  Buka Logic Circuit →
                </a>
              </article>
            </div>
          </div>
        </section>
      </main>

      <footer className="ld-footer">
        <div className="ld-container">
          <div className="ld-footer-row">
            <Link className="ld-brand" to="/">
              <span className="ld-brand-pill" aria-hidden="true">
                <svg
                  width="16"
                  height="12"
                  viewBox="0 0 20 14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M1 7H5L7 2L10 12L13 2L15 7H19" />
                </svg>
              </span>
              <span>EleCircuits</span>
            </Link>
            <nav className="ld-footer-nav" aria-label="Navigasi kaki halaman">
              <a
                href="/simulator?mode=electronic"
                onClick={handleProtectedClick("/simulator?mode=electronic")}
              >
                Electronic Circuit
              </a>
              <a
                href="/simulator?mode=logic"
                onClick={handleProtectedClick("/simulator?mode=logic")}
              >
                Logic Circuit
              </a>
            </nav>
            <span className="ld-footer-copy">
              © 2026 EleCircuits · Papan Simulasi Elektro
            </span>
          </div>
        </div>
      </footer>

      <AuthModal
        open={modalOpen}
        contextText={modalContext}
        showSimulatorLink
        onAuthenticated={() => {
          if (pendingPath) {
            const dest = pendingPath;
            setPendingPath("");
            navigate(dest);
          }
        }}
        onClose={() => {
          setPendingPath("");
          setModalOpen(false);
        }}
      />
    </>
  );
}
