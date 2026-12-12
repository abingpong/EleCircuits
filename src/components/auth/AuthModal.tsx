import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { AuthForm } from "./AuthForm";

interface AuthModalProps {
  open: boolean;
  contextText?: string;
  showSimulatorLink?: boolean;
  onAuthenticated?: () => void;
  onClose: () => void;
}

export function AuthModal({
  open,
  contextText,
  showSimulatorLink = false,
  onAuthenticated,
  onClose,
}: AuthModalProps) {
  const { user, displayName, signOut } = useAuth();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
      if (!user) {
        requestAnimationFrame(() => emailInputRef.current?.focus());
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, user]);

  async function handleSignOut() {
    try {
      await signOut();
      onClose();
    } catch (err) {
      console.error("Gagal keluar:", err);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      id="auth-modal"
      className="modal"
      aria-labelledby="auth-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="modal-header">
        <h2 id="auth-modal-title">Akun EleCircuits</h2>
        <button
          className="btn btn-ghost btn-sm"
          type="button"
          aria-label="Tutup dialog"
          onClick={onClose}
        >
          Tutup
        </button>
      </div>
      <div className="modal-body">
        {!user ? (
          <div id="auth-modal-form-wrap" className="modal-body" style={{ padding: 0 }}>
            <p id="auth-modal-context" className="modal-note">
              {contextText ||
                "Masuk dengan akun Google atau Email untuk membuka papan simulator dan menyimpan rangkaianmu di cloud."}
            </p>
            <AuthForm
              idPrefix="auth"
              emailInputRef={emailInputRef}
              onSuccess={() => {
                onAuthenticated?.();
                onClose();
              }}
            />
          </div>
        ) : (
          <div id="auth-signed-view" className="modal-body" style={{ padding: 0 }}>
            <p>
              <strong id="auth-signed-name">{displayName}</strong>
            </p>
            <p className="modal-note" id="auth-signed-email">
              {user.email || "Akun terautentikasi"}
            </p>
            <div className="modal-actions">
              <button
                className="btn btn-danger"
                type="button"
                id="auth-signout"
                onClick={handleSignOut}
              >
                Keluar
              </button>
              {showSimulatorLink ? (
                <Link className="btn btn-primary" to="/simulator" onClick={onClose}>
                  Buka Papan Simulator
                </Link>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
