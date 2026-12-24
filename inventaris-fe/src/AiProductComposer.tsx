import { useState } from "react";
import type { FormEvent } from "react";
import { api } from "./api";
import type { ParsedProductDraft } from "./types";

interface AiProductComposerProps {
  onParsed: (draft: ParsedProductDraft) => void;
}

export function AiProductComposer({ onParsed }: AiProductComposerProps) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (text.trim().length < 3) return;

    setLoading(true);
    setError(null);
    try {
      const draft = await api.parseProduct(text.trim());
      onParsed(draft);
      setText("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memproses dengan AI",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="card">
      <h2>Isi Form dengan AI (Gemini)</h2>
      <form className="ai-form" onSubmit={handleSubmit}>
        <label>
          Deskripsi produk dalam bahasa natural
          <textarea
            rows={2}
            placeholder="Contoh: Tambah Indomie Goreng SKU IND-01 harga 3500 stok 40 batas menipis 10 kategori Makanan"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {error && (
          <div className="error" role="alert">
            <span>{error}</span>
          </div>
        )}
        <div className="row">
          <button type="submit" disabled={loading || text.trim().length < 3}>
            {loading ? "Memproses..." : "Isi Form dengan AI"}
          </button>
        </div>
      </form>
    </section>
  );
}
