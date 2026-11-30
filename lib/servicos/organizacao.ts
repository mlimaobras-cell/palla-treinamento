// Organização: empresa → unidade → obra, e equipes dentro da obra (com líder).
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { exigir, type Ator } from "@/lib/permissoes";

export async function criarUnidade(ator: Ator, d: { empresaId: string; nome: string; cidade?: string; uf?: string }) {
  exigir(ator, "obra.gerir");
  if (!d.nome.trim() || !d.empresaId) throw new Error("Informe empresa e nome da unidade.");
  const [u] = await db.insert(schema.unidades).values({ empresaId: d.empresaId, nome: d.nome.trim(), cidade: d.cidade?.trim() || null, uf: d.uf?.trim().toUpperCase().slice(0, 2) || null }).returning();
  await auditar(ator, "unidade.criada", "unidade", u.id, { nome: u.nome });
  return u;
}

export async function criarEquipe(ator: Ator, d: { obraId: string; nome: string; liderId?: string | null }) {
  exigir(ator, "obra.gerir");
  if (!d.nome.trim() || !d.obraId) throw new Error("Informe obra e nome da equipe.");
  const [e] = await db.insert(schema.equipes).values({ obraId: d.obraId, nome: d.nome.trim(), liderId: d.liderId || null }).returning();
  await auditar(ator, "equipe.criada", "equipe", e.id, { obraId: d.obraId, liderId: d.liderId ?? null });
  return e;
}

export async function alterarObra(ator: Ator, obraId: string, d: { unidadeId: string | null; status: "PLANEJADA" | "EM_ANDAMENTO" | "CONCLUIDA" | "SUSPENSA"; cidade: string | null; uf: string | null; gestorId: string | null }) {
  exigir(ator, "obra.gerir");
  await db.update(schema.obras).set({ ...d, ativa: !["CONCLUIDA", "SUSPENSA"].includes(d.status) }).where(eq(schema.obras.id, obraId));
  await auditar(ator, "obra.alterada", "obra", obraId, d);
}
