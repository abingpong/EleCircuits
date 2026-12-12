import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { AuthForm } from "./AuthForm";

export function AuthGate() {
  const { user, authResolved } = useAuth();
  const isUnlocked = authResolved && Boolean(user);

  if (isUnlocked) return null;

  return (
    <div
      id="auth-gate"
      className="auth-gate"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gate-title"
    >
      <div className="auth-gate-card">
        {!authResolved ? (
          <div
            id="auth-gate-loading"
            className="modal-note"
            style={{ textAlign: "center", padding: "1.5rem 0" }}
          >
            Memeriksa sesi login akun...
          </div>
        ) : (
          <div id="auth-gate-content" className="modal-body" style={{ padding: 0 }}>
            <div className="auth-gate-head">
              <div className="brand">
                <span className="brand-mark" aria-hidden="true">
                  <svg
                    width="18"
                    height="12"
                    viewBox="0 0 20 14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M1 7H5L7 2L10 12L13 2L15 7H19" />
                  </svg>
                </span>
                <span>EleCircuits</span>
              </div>
              <h1 id="gate-title">Masuk untuk Membuka Simulator</h1>
              <p className="modal-note">
                Masuk dengan Google atau Email untuk mengakses papan blueprint dan menyimpan
                rangkaian di akun cloud-mu.
              </p>
            </div>

            <AuthForm idPrefix="gate" />

            <div className="auth-gate-foot">
              <Link to="/">← Kembali ke Beranda</Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
