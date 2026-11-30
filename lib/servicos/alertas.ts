// Alertas de vencimento (Etapa 4). A rotina diária olha os prazos calculados (treinamentos, ASO, documentos, Central,
// PGR/PCMSO, experiência, prazos manuais) e cria UM alerta por prazo e janela (padrão: 30, 15, 7 dias e no dia).
// Nunca duplica na mesma janela (índice único). Os novos alertas vão por e-mail aos responsáveis; no painel ficam
// até alguém marcar como resolvido, com atalho para avisar o funcionário pelo WhatsApp.
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { enviarEmail } from "@/lib/email";
import { fmtData } from "@/lib/formato";
import { exigir, type Ator } from "@/lib/permissoes";
import { obrasVisiveis } from "./escopo";
import { listarPrazos } from "./prazos";

export const JANELAS_PADRAO = [30, 15, 7, 0];

export async function janelasAlerta(): Promise<number[]> {
  const c = await db.query.configuracoes.findFirst({ where: eq(schema.configuracoes.chave, "alertas.janelas") });
  const v = Array.isArray(c?.valor) ? (c!.valor as unknown[]).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 365) : [];
  return [...new Set(v.length ? v : JANELAS_PADRAO)].sort((a, b) => b - a);
}

export async function salvarJanelas(ator: Ator, janelas: number[]) {
  if (ator.perfil !== "ADMIN") throw new Error("Só o administrador altera as janelas de alerta.");
  const v = [...new Set(janelas.filter((n) => Number.isInteger(n) && n >= 0 && n <= 365))].sort((a, b) => b - a);
  if (!v.length) throw new Error("Informe pelo menos uma janela (ex.: 30, 15, 7, 0).");
  await db.insert(schema.configuracoes).values({ chave: "alertas.janelas", valor: v, atualizadoPorNome: ator.nome })
    .onConflictDoUpdate({ target: schema.configuracoes.chave, set: { valor: v, atualizadoEm: new Date(), atualizadoPorNome: ator.nome } });
  await auditar(ator, "alertas.janelas", "configuracao", "alertas.janelas", { janelas: v });
  return v;
}

/** Janela em que o prazo está hoje: vencido ou no dia → 0; senão a menor janela que já alcançou o prazo. */
export function janelaDe(dias: number, janelas: number[]) {
  if (dias <= 0) return janelas.includes(0) ? 0 : null;
  const cabe = janelas.filter((j) => j > 0 && dias <= j);
  return cabe.length ? Math.min(...cabe) : null;
}

/** Rotina diária: cria os alertas novos e envia um resumo por e-mail a cada responsável. Pode rodar várias vezes no dia. */
export async function gerarAlertas(hoje = new Date()) {
  const janelas = await janelasAlerta();
  const prazos = await listarPrazos({ hoje, janelaDias: Math.max(...janelas, 0) });
  const novos: (typeof schema.alertas.$inferSelect)[] = [];
  for (const p of prazos) {
    const j = janelaDe(p.dias, janelas);
    if (j === null) continue;
    const r = await db.insert(schema.alertas).values({
      chave: p.chave, janela: j, tipo: p.tipo, titulo: p.titulo, venceEm: p.venceEm, colaboradorId: p.colaboradorId ?? null, obraId: p.obraId ?? null, href: p.href ?? null,
    }).onConflictDoNothing().returning();
    novos.push(...r);
  }
  // destinatários: administração, RH e SST com e-mail; e o gestor da obra para o que é da obra dele
  const equipe = await db.query.usuarios.findMany({ where: and(eq(schema.usuarios.ativo, true), inArray(schema.usuarios.perfil, ["ADMIN", "RH", "SST"])) });
  const obras = await db.query.obras.findMany();
  const porEmail = new Map<string, (typeof novos)[number][]>();
  for (const a of novos) {
    const para = new Set(equipe.map((u) => u.email).filter(Boolean) as string[]);
    const gestorId = a.obraId ? obras.find((o) => o.id === a.obraId)?.gestorId : null;
    if (gestorId) { const g = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.id, gestorId) }); if (g?.email && g.ativo) para.add(g.email); }
    for (const e of para) porEmail.set(e, [...(porEmail.get(e) ?? []), a]);
  }
  const base = (process.env.APP_URL ?? "").replace(/\/$/, "");
  let emails = 0; let motivoSemEmail: string | undefined;
  for (const [email, lista] of porEmail) {
    const texto = `Alertas de vencimento do Portal Grupo Palla (${fmtData(hoje)}):\n\n` +
      lista.map((a) => `• ${a.titulo} — ${a.janela === 0 ? (a.venceEm < hoje ? "VENCIDO em" : "vence HOJE") : `vence em ${a.janela} dias ou menos:`} ${fmtData(a.venceEm)}${a.href ? `\n  ${base}${a.href}` : ""}`).join("\n") +
      `\n\nVeja e marque como resolvido em ${base}/admin/prazos`;
    const r = await enviarEmail([email], `Portal Palla: ${lista.length} alerta(s) de vencimento`, texto);
    if (r.enviado) {
      emails++;
      await db.update(schema.alertas).set({ emailEnviadoEm: new Date(), emailPara: email }).where(inArray(schema.alertas.id, lista.map((a) => a.id)));
    } else motivoSemEmail = r.motivo;
  }
  await auditar(null, "alertas.rotina", "alerta", null, { novos: novos.length, emails, motivoSemEmail: motivoSemEmail ?? null });
  return { novos: novos.length, emails, motivoSemEmail };
}

export async function alertasAbertos(ator: Ator) {
  exigir(ator, "prazo.ver");
  const vis = await obrasVisiveis(ator);
  const lista = await db.query.alertas.findMany({ where: isNull(schema.alertas.resolvidoEm), orderBy: [desc(schema.alertas.criadoEm)], limit: 500 });
  // um por prazo: a janela mais recente
  const porChave = new Map<string, (typeof lista)[number]>();
  for (const a of lista) if (!porChave.has(a.chave)) porChave.set(a.chave, a);
  return [...porChave.values()].filter((a) => !vis || (a.obraId && vis.includes(a.obraId))).sort((a, b) => +a.venceEm - +b.venceEm);
}

/** Resolve todos os alertas abertos daquele prazo (todas as janelas). */
export async function resolverAlerta(ator: Ator, alertaId: string) {
  exigir(ator, "prazo.ver");
  const a = await db.query.alertas.findFirst({ where: eq(schema.alertas.id, alertaId) });
  if (!a) throw new Error("Alerta não encontrado.");
  await db.update(schema.alertas).set({ resolvidoEm: new Date(), resolvidoPorNome: ator.nome }).where(and(eq(schema.alertas.chave, a.chave), isNull(schema.alertas.resolvidoEm)));
  await auditar(ator, "alerta.resolvido", "alerta", alertaId, { chave: a.chave });
}
