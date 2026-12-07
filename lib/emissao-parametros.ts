// Parâmetros do lote da emissão livre, levados na URL entre a emissão, a tela de conclusão e o PDF.
import type { DocLote, PedidoLote } from "@/lib/servicos/emissao-livre";

const DOCS: DocLote[] = ["certificado", "avaliacao", "gabarito", "anuencia", "proficiencia"];
const data = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T12:00:00`) : null);
const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

export function montarParametros(p: PedidoLote) {
  const q = new URLSearchParams();
  q.set("col", p.colaboradorId);
  q.set("cursos", p.cursoIds.join(","));
  if (p.certificadoIds.length) q.set("certs", p.certificadoIds.join(","));
  if (p.instrutorId) q.set("inst", p.instrutorId);
  q.set("docs", p.docs.join(","));
  if (p.destinatario) q.set("dest", p.destinatario);
  if (p.obra) q.set("obra", p.obra);
  if (p.dataInicio) q.set("ini", iso(p.dataInicio));
  if (p.dataConclusao) q.set("fim", iso(p.dataConclusao));
  if (p.local) q.set("local", p.local);
  return q.toString();
}

export function lerParametros(q: URLSearchParams): PedidoLote {
  const lista = (k: string) => (q.get(k) ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return {
    colaboradorId: q.get("col") ?? "",
    cursoIds: lista("cursos"),
    certificadoIds: lista("certs"),
    instrutorId: q.get("inst") || null,
    docs: lista("docs").filter((d): d is DocLote => DOCS.includes(d as DocLote)),
    destinatario: q.get("dest") ?? "",
    obra: q.get("obra") ?? "",
    dataInicio: data(q.get("ini")),
    dataConclusao: data(q.get("fim")),
    local: q.get("local") ?? "",
  };
}
