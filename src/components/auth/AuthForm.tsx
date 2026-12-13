import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "../../context/AuthContext";
import { translateAuthError } from "../../lib/authService";

interface AuthFormProps {
  idPrefix: string;
  onSuccess?: () => void;
  emailInputRef?: React.RefObject<HTMLInputElement | null>;
}

export function AuthForm({ idPrefix, onSuccess, emailInputRef }: AuthFormProps) {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle, resetPassword } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [name, setName] = useState("");
  const [nim, setNim] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const nameRef = useRef<HTMLInputElement | null>(null);
  const internalEmailRef = useRef<HTMLInputElement | null>(null);
  const passRef = useRef<HTMLInputElement | null>(null);

  const isSignup = mode === "signup";
  const isReset = mode === "reset";

  function switchMode(next: "signin" | "signup" | "reset") {
    setMode(next);
    setError("");
    setNotice("");
  }

  async function handleGoogle() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await signInWithGoogle();
      onSuccess?.();
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    const cleanEmail = email.trim();
    const cleanName = name.trim();
    const cleanNim = nim.trim();

    if (isReset) {
      if (!cleanEmail) {
        setError("Masukkan alamat email akun yang ingin direset.");
        (emailInputRef?.current || internalEmailRef.current)?.focus();
        return;
      }
      setBusy(true);
      try {
        await resetPassword(cleanEmail);
        setNotice(
          "Tautan reset kata sandi telah dikirim ke email kamu. Periksa kotak masuk atau folder spam."
        );
      } catch (err) {
        setError(translateAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (isSignup && !cleanName) {
      setError("Masukkan nama lengkap atau panggilan terlebih dahulu.");
      nameRef.current?.focus();
      return;
    }
    if (!cleanEmail) {
      setError("Masukkan alamat email terlebih dahulu.");
      (emailInputRef?.current || internalEmailRef.current)?.focus();
      return;
    }
    if (password.length < 6) {
      setError("Kata sandi minimal 6 karakter.");
      passRef.current?.focus();
      return;
    }

    setBusy(true);
    try {
      if (isSignup) {
        await signUpWithEmail({
          name: cleanName,
          nim: cleanNim,
          email: cleanEmail,
          password,
        });
      } else {
        await signInWithEmail(cleanEmail, password);
      }
      onSuccess?.();
    } catch (err) {
      setError(translateAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!isReset ? (
        <>
          <button
            className="btn btn-google"
            type="button"
            disabled={busy}
            data-google-signin
            onClick={handleGoogle}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.2 0 6-1.1 8-3l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.8-5H1.2v3.1A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.2 14.2A7.2 7.2 0 0 1 4.8 12c0-.8.1-1.5.4-2.2V6.7H1.2a12 12 0 0 0 0 10.6l4-3.1z"
              />
              <path
                fill="#EA4335"
                d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C18 1.2 15.2 0 12 0A12 12 0 0 0 1.2 6.7l4 3.1c1-2.9 3.7-5 6.8-5z"
              />
            </svg>
            <span>Lanjutkan dengan Google</span>
          </button>

          <div className="auth-divider">
            <span>atau pakai email</span>
          </div>

          <div className="auth-tabs" role="group" aria-label="Pilih mode autentikasi">
            <button
              type="button"
              data-auth-tab="signin"
              aria-pressed={!isSignup}
              onClick={() => switchMode("signin")}
            >
              Masuk
            </button>
            <button
              type="button"
              data-auth-tab="signup"
              aria-pressed={isSignup}
              onClick={() => switchMode("signup")}
            >
              Daftar
            </button>
          </div>
        </>
      ) : (
        <div className="auth-reset-head">
          <h3>Reset Kata Sandi</h3>
          <p className="modal-note">
            Masukkan email yang terdaftar untuk menerima tautan pengaturan ulang kata sandi.
          </p>
        </div>
      )}

      <form data-auth-form className="modal-body" style={{ padding: 0 }} onSubmit={handleSubmit} noValidate>
        <div className="field" hidden={!isSignup || isReset}>
          <label htmlFor={`${idPrefix}-name`}>Nama atau Panggilan</label>
          <input
            ref={nameRef}
            id={`${idPrefix}-name`}
            data-field="name"
            className="input"
            type="text"
            autoComplete="name"
            placeholder="Contoh: Nabil"
            required={isSignup}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="field" hidden={!isSignup || isReset}>
          <label htmlFor={`${idPrefix}-nim`}>NIM / Kelas (opsional)</label>
          <input
            id={`${idPrefix}-nim`}
            data-field="nim"
            className="input"
            type="text"
            placeholder="Contoh: D400240012 · Elektro A"
            value={nim}
            onChange={(e) => setNim(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}-email`}>Email</label>
          <input
            ref={(node) => {
              internalEmailRef.current = node;
              if (emailInputRef) emailInputRef.current = node;
            }}
            id={`${idPrefix}-email`}
            data-field="email"
            className="input"
            type="email"
            autoComplete="email"
            placeholder="nama@email.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="field" hidden={isReset}>
          <label htmlFor={`${idPrefix}-password`}>Kata Sandi</label>
          <input
            ref={passRef}
            id={`${idPrefix}-password`}
            data-field="password"
            className="input"
            type="password"
            autoComplete={isSignup ? "new-password" : "current-password"}
            placeholder="Minimal 6 karakter"
            required={!isReset}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {!isSignup && !isReset ? (
            <div className="auth-forgot-row">
              <button
                type="button"
                className="auth-link-btn"
                onClick={() => switchMode("reset")}
              >
                Lupa kata sandi?
              </button>
            </div>
          ) : null}
        </div>
        <p data-auth-error className="form-error" role="alert">
          {error}
        </p>
        {notice ? (
          <p className="form-success" role="status">
            {notice}
          </p>
        ) : null}
        <div className="modal-actions">
          {isReset ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => switchMode("signin")}
            >
              Kembali ke Masuk
            </button>
          ) : null}
          <button
            className="btn btn-primary"
            type="submit"
            disabled={busy}
            data-auth-submit
            style={isReset ? undefined : { width: "100%" }}
          >
            {isReset ? "Kirim Tautan Reset" : isSignup ? "Daftar & Masuk" : "Masuk"}
          </button>
        </div>
      </form>
    </>
  );
}
