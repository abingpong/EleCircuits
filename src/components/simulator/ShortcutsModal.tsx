import { useEffect, useRef } from "react";

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: "Kanvas & Navigasi",
    items: [
      { keys: "Seret area kosong", desc: "Geser (pan) papan blueprint" },
      { keys: "Scroll / Cubit 2 jari", desc: "Perbesar atau perkecil kanvas" },
      { keys: "Shift + Seret", desc: "Seleksi kotak (multi-komponen)" },
      { keys: "/", desc: "Fokus ke pencarian komponen di palet" },
      { keys: "?", desc: "Buka / tutup panduan pintasan ini" },
    ],
  },
  {
    title: "Edit & Seleksi",
    items: [
      { keys: "R", desc: "Putar komponen terpilih 90°" },
      { keys: "Del / Backspace", desc: "Hapus komponen atau kabel terpilih" },
      { keys: "Ctrl + C / Ctrl + V", desc: "Salin dan tempel komponen" },
      { keys: "Ctrl + D", desc: "Duplikat komponen terpilih" },
      { keys: "Ctrl + Z / Ctrl + Y", desc: "Undo dan Redo perubahan" },
      { keys: "Esc", desc: "Batalkan kabel / pilihan / mode probe" },
    ],
  },
  {
    title: "Simulasi & Penyimpanan",
    items: [
      { keys: "Space", desc: "Play atau Jeda simulasi" },
      { keys: "P", desc: "Aktif/matikan Probe ΔV & Thevenin (mode Electronic)" },
      { keys: "Ctrl + S", desc: "Simpan / perbarui rangkaian ke akun cloud" },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      id="shortcuts-modal"
      className="modal shortcuts-modal"
      aria-labelledby="shortcuts-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="modal-header">
        <h2 id="shortcuts-modal-title">Panduan Pintasan Papan</h2>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
          Tutup
        </button>
      </div>
      <div className="modal-body">
        <div className="shortcuts-grid">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="shortcuts-group">
              <h3>{group.title}</h3>
              <dl className="shortcuts-list">
                {group.items.map((item) => (
                  <div key={item.keys} className="shortcut-row">
                    <dt>
                      <kbd className="mono">{item.keys}</kbd>
                    </dt>
                    <dd>{item.desc}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}
