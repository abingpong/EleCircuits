import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "../../context/AuthContext";
import { deleteCircuit, listCircuits, saveCircuit } from "../../lib/authService";
import type { CircuitComponent, CircuitMode, SavedCircuit, Wire } from "../../types/circuit";

interface ProjectsModalProps {
  open: boolean;
  activeMode: CircuitMode;
  components: CircuitComponent[];
  wires: Wire[];
  onLoadCircuit: (item: SavedCircuit) => void;
  onStatus: (msg: string) => void;
  onClose: () => void;
}

export function ProjectsModal({
  open,
  activeMode,
  components,
  wires,
  onLoadCircuit,
  onStatus,
  onClose,
}: ProjectsModalProps) {
  const { user } = useAuth();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [name, setName] = useState("");
  const [items, setItems] = useState<SavedCircuit[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const refreshList = useCallback(async () => {
    if (!user) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const list = await listCircuits(user.uid);
      setItems(list);
    } catch (err) {
      const msg = (err as Error)?.message || "coba lagi";
      setError("Gagal memuat data cloud: " + msg);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      setName("");
      setError("");
      if (!dialog.open) dialog.showModal();
      void refreshList();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, refreshList]);

  useEffect(() => {
    if (!user && open) {
      onClose();
    }
  }, [user, open, onClose]);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    const cleanName = name.trim();
    if (!cleanName || !user) return;
    setError("");
    setSaving(true);
    try {
      await saveCircuit(user, {
        name: cleanName,
        mode: activeMode,
        components: structuredClone(components),
        wires: structuredClone(wires),
      });
      setName("");
      await refreshList();
      onStatus("Rangkaian disimpan ke cloud: " + cleanName);
    } catch (err) {
      setError((err as Error)?.message || "Gagal menyimpan rangkaian ke cloud.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!user) return;
    setDeletingId(id);
    setError("");
    try {
      await deleteCircuit(user.uid, id);
      await refreshList();
      onStatus("Rangkaian dihapus dari cloud.");
    } catch (err) {
      setError("Gagal menghapus rangkaian: " + ((err as Error)?.message || "coba lagi"));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      id="projects-modal"
      className="modal"
      aria-labelledby="projects-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="modal-header">
        <h2 id="projects-modal-title">Simpan &amp; Muat Rangkaian</h2>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
          Tutup
        </button>
      </div>
      <div className="modal-body">
        <form id="save-circuit-form" className="modal-body" style={{ padding: 0 }} onSubmit={handleSave}>
          <div className="field">
            <label htmlFor="save-circuit-name">Nama Rangkaian</label>
            <input
              id="save-circuit-name"
              className="input"
              type="text"
              placeholder="Contoh: Tugas 1 Pembagi Tegangan"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <p id="save-circuit-error" className="form-error" role="alert">
            {error}
          </p>
          <div className="modal-actions">
            <button
              className="btn btn-primary"
              type="submit"
              id="btn-save-circuit-submit"
              disabled={saving}
            >
              {saving ? "Menyimpan..." : "Simpan ke Akun Cloud"}
            </button>
          </div>
        </form>

        <div className="field">
          <label>Rangkaian Tersimpan di Akunmu (Cloud)</label>
          <div id="saved-circuits-list" className="saved-list">
            {loading ? (
              <p className="palette-hint">Memuat rangkaian dari cloud...</p>
            ) : items.length === 0 ? (
              <p className="palette-hint">Belum ada rangkaian tersimpan di akunmu.</p>
            ) : (
              items.map((item) => {
                const count = Array.isArray(item.components) ? item.components.length : 0;
                return (
                  <div key={item.id} className="saved-item">
                    <div>
                      <strong>{item.name}</strong>
                      <div className="saved-item-meta">
                        {item.mode === "logic" ? "Logic" : "Electronic"} ·{" "}
                        {item.ownerName || "Cloud"} · {count} komponen
                      </div>
                    </div>
                    <div className="inspector-actions">
                      <button
                        className="btn btn-primary btn-sm"
                        type="button"
                        onClick={() => {
                          onLoadCircuit(item);
                          onClose();
                        }}
                      >
                        Muat
                      </button>
                      <button
                        className="btn btn-danger btn-sm"
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item.id)}
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
}
