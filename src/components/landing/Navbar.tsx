import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";

interface NavbarProps {
  onOpenAuth: () => void;
  onProtectedNav: (path: string) => void;
}

export function Navbar({ onOpenAuth, onProtectedNav }: NavbarProps) {
  const { user, displayName } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === "light";

  return (
    <header className="ld-header">
      <nav className="ld-nav" aria-label="Navigasi utama">
        <Link className="ld-brand" to="/" aria-current="page">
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

        <div className="ld-nav-links">
          <a href="#mode-papan">Mode &amp; Template</a>
          <a
            href="/simulator?mode=electronic"
            onClick={(e) => {
              e.preventDefault();
              onProtectedNav("/simulator?mode=electronic");
            }}
          >
            Elektronika
          </a>
          <a
            href="/simulator?mode=logic"
            onClick={(e) => {
              e.preventDefault();
              onProtectedNav("/simulator?mode=logic");
            }}
          >
            Logika
          </a>
        </div>

        <div className="ld-nav-actions">
          <button
            className="ld-icon-btn"
            type="button"
            data-theme-toggle
            aria-label={isLight ? "Aktifkan tema gelap" : "Aktifkan tema terang"}
            aria-pressed={isLight}
            onClick={toggleTheme}
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
            </svg>
          </button>

          <button
            className={`ld-nav-signin${user ? " is-signed-in" : ""}`}
            type="button"
            data-auth-trigger
            aria-label={user ? `Akun ${displayName}` : "Masuk atau daftar akun"}
            onClick={onOpenAuth}
          >
            {user ? displayName[0]?.toUpperCase() || "U" : "Masuk"}
          </button>

          <a
            className="ld-pill-cta"
            href="/simulator"
            onClick={(e) => {
              e.preventDefault();
              onProtectedNav("/simulator");
            }}
          >
            Mulai Simulasi
          </a>
        </div>
      </nav>
    </header>
  );
}
