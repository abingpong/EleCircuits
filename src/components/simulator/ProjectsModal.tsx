import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "../../context/AuthContext";
import { deleteCircuit, listCircuits, saveCircuit } from "../../lib/authService";
import type { CircuitComponent, CircuitMode, SavedCircuit, Wire } from "../../types/circuit";

interface ProjectsModalProps {
  open: boolean;
  activeMode: CircuitMode;
  activeProjectId: string | null;
  activeProjectName: string | null;
  components: CircuitComponent[];
  wires: Wire[];
  onLoadCircuit: (item: SavedCircuit) => void;
  onSavedProject: (saved: SavedCircuit) => void;
  onStatus: (msg: string) => void;
  onClose: () => void;
}

export function ProjectsModal({
  open,
  activeMode,
  activeProjectId,
  activeProjectName,
  components,
  wires,
  onLoadCircuit,
  onSavedProject,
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
      setName(activeProjectName || "");
      setError("");
      if (!dialog.open) dialog.showModal();
      void refreshList();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, activeProjectName, refreshList]);

  useEffect(() => {
    if (!user && open) {
      onClose();
    }
  }, [user, open, onClose]);

  async function saveWithMode(overwriteActive: boolean) {
    const cleanName = name.trim();
    if (!cleanName || !user) return;
    setError("");
    setSaving(true);
    try {
      const saved = await saveCircuit(user, {
        id: overwriteActive && activeProjectId ? activeProjectId : undefined,
        name: cleanName,
        mode: activeMode,
        components: structuredClone(components),
        wires: structuredClone(wires),
      });
      onSavedProject(saved);
      await refreshList();
      onStatus(
        overwriteActive && activeProjectId
          ? "Proyek aktif diperbarui di cloud: " + saved.name
          : "Rangkaian disimpan ke cloud: " + saved.name
      );
    } catch (err) {
      setError((err as Error)?.message || "Gagal menyimpan rangkaian ke cloud.");
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void saveWithMode(Boolean(activeProjectId));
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
        <form id="save-circuit-form" className="modal-body" style={{ padding: 0 }} onSubmit={handleSubmit}>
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
            {activeProjectId ? (
              <>
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={saving || !name.trim()}
                  onClick={() => void saveWithMode(false)}
                >
                  Simpan sebagai Baru
                </button>
                <button
                  className="btn btn-primary"
                  type="submit"
                  id="btn-save-circuit-submit"
                  disabled={saving || !name.trim()}
                >
                  {saving ? "Menyimpan..." : "Perbarui Proyek Aktif"}
                </button>
              </>
            ) : (
              <button
                className="btn btn-primary"
                type="submit"
                id="btn-save-circuit-submit"
                disabled={saving || !name.trim()}
              >
                {saving ? "Menyimpan..." : "Simpan ke Akun Cloud"}
              </button>
            )}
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
                const isActive = activeProjectId === item.id;
                return (
                  <div key={item.id} className={`saved-item${isActive ? " is-active" : ""}`}>
                    <div>
                      <strong>
                        {item.name}
                        {isActive ? <span className="saved-active-badge">Aktif</span> : null}
                      </strong>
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
