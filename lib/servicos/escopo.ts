// Escopo da liderança: quais obras um gestor/encarregado enxerga.
// Fontes: obra que ele gere, equipe que lidera, alocação vigente em que é o líder e ampliação autorizada (com validade).
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { exigir, type Ator } from "@/lib/permissoes";

export async function obrasDaLideranca(usuarioId: string, hoje = new Date()): Promise<string[]> {
  const [gere, lidera, alocado, escopos] = await Promise.all([
    db.select({ id: schema.obras.id }).from(schema.obras).where(eq(schema.obras.gestorId, usuarioId)),
    db.select({ id: schema.equipes.obraId }).from(schema.equipes).where(and(eq(schema.equipes.liderId, usuarioId), eq(schema.equipes.ativa, true))),
    db.select({ id: schema.alocacoes.obraId }).from(schema.alocacoes).where(and(eq(schema.alocacoes.liderId, usuarioId), isNull(schema.alocacoes.fim))),
    db.select({ id: schema.usuarioEscopos.referenciaId }).from(schema.usuarioEscopos).where(and(
      eq(schema.usuarioEscopos.usuarioId, usuarioId), eq(schema.usuarioEscopos.tipo, "OBRA"), isNull(schema.usuarioEscopos.revogadoEm),
      or(isNull(schema.usuarioEscopos.validoAte), gt(schema.usuarioEscopos.validoAte, hoje)),
    )),
  ]);
  return [...new Set([...gere, ...lidera, ...alocado, ...escopos].map((r) => r.id))];
}

export async function ampliarEscopo(ator: Ator, d: { usuarioId: string; obraId: string; validoAte: Date | null; motivo: string }) {
  exigir(ator, "escopo.gerir");
  if (!d.motivo.trim()) throw new Error("Informe o motivo da autorização.");
  const u = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.id, d.usuarioId) });
  if (!u || u.perfil !== "GESTOR_OBRA") throw new Error("A ampliação de escopo vale para gestores de obra.");
  const [e] = await db.insert(schema.usuarioEscopos).values({
    usuarioId: d.usuarioId, tipo: "OBRA", referenciaId: d.obraId, validoAte: d.validoAte, motivo: d.motivo.trim(), autorizadoPorId: ator.id,
  }).returning();
  await auditar(ator, "escopo.ampliado", "usuario", d.usuarioId, { obraId: d.obraId, validoAte: d.validoAte?.toISOString() ?? null, motivo: d.motivo });
  return e;
}

export async function revogarEscopo(ator: Ator, escopoId: string) {
  exigir(ator, "escopo.gerir");
  const [e] = await db.update(schema.usuarioEscopos).set({ revogadoEm: new Date() }).where(eq(schema.usuarioEscopos.id, escopoId)).returning();
  if (e) await auditar(ator, "escopo.revogado", "usuario", e.usuarioId, { obraId: e.referenciaId });
}

/** Confere se o ator enxerga a obra. Só a liderança (GESTOR_OBRA) tem restrição. */
export async function atorVeObra(ator: Pick<Ator, "id" | "perfil" | "obrasPermitidas">, obraId: string | null | undefined) {
  if (ator.perfil !== "GESTOR_OBRA") return true;
  const lista = ator.obrasPermitidas ?? await obrasDaLideranca(ator.id);
  return !!obraId && lista.includes(obraId);
}

/** Obras visíveis para filtros de listas: undefined = todas. */
export async function obrasVisiveis(ator: Pick<Ator, "id" | "perfil" | "obrasPermitidas">) {
  if (ator.perfil !== "GESTOR_OBRA") return undefined;
  return ator.obrasPermitidas ?? await obrasDaLideranca(ator.id);
}
