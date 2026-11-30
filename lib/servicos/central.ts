// Central de Documentos da Palla e de SST (Etapa 4) — o MESMO módulo de documentos da admissão e dos certificados
// (tabela documentos, tipo CENTRAL), com categoria, escopo (empresa, unidade, obra ou funcionário) e revisões.
// Revisão: EM_REVISAO → VIGENTE (a anterior vira OBSOLETO) | DEVOLVIDA. A vigente continua disponível enquanto a nova
// está em revisão. Aprovação por pessoa diferente de quem enviou, quando a categoria exige.
// Acesso: categoria (perfis) + escopo (obras da liderança) + situação (liderança só vê a vigente), no servidor.
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { juntarEmPdf, type Parte } from "@/lib/pdf-fotos";
import { exigir, pode, type Ator } from "@/lib/permissoes";
import { obrasVisiveis } from "./escopo";

export const SITUACAO_REVISAO: Record<string, { rotulo: string; cor: string }> = {
  EM_REVISAO: { rotulo: "Em revisão", cor: "amarelo" }, VIGENTE: { rotulo: "Vigente", cor: "verde" },
  OBSOLETO: { rotulo: "Obsoleto", cor: "cinza" }, DEVOLVIDA: { rotulo: "Devolvida", cor: "vermelho" },
};
export const ESCOPO: Record<string, string> = { EMPRESA: "Empresa", UNIDADE: "Unidade", OBRA: "Obra", COLABORADOR: "Funcionário" };
const LIDERANCA = new Set(["GESTOR_OBRA"]);

type Doc = typeof schema.documentos.$inferSelect;
type Categoria = typeof schema.documentoCategorias.$inferSelect;

export const categorias = () => db.query.documentoCategorias.findMany({ where: eq(schema.documentoCategorias.ativo, true), orderBy: asc(schema.documentoCategorias.ordem) });
export const categoriaPermite = (ator: Ator, cat: Categoria) => ator.perfil === "ADMIN" || cat.perfis.includes(ator.perfil);

/** Contexto de escopo do ator: quais obras e unidades ele enxerga (null = todas). */
async function contextoEscopo(ator: Ator) {
  const obras = await obrasVisiveis(ator);
  if (!obras) return { obras: null as string[] | null, unidades: null as string[] | null };
  const lista = obras.length ? await db.query.obras.findMany({ where: inArray(schema.obras.id, obras) }) : [];
  return { obras, unidades: [...new Set(lista.map((o) => o.unidadeId).filter(Boolean) as string[])] };
}

function permiteDoc(ator: Ator, d: Doc, cat: Categoria | undefined, ctx: Awaited<ReturnType<typeof contextoEscopo>>) {
  if (!cat || !categoriaPermite(ator, cat)) return false;
  if (ator.perfil === "ADMIN") return true;
  // documento individual (central): só RH, SST e administrador
  if (d.escopo === "COLABORADOR") return ["RH", "SST"].includes(ator.perfil);
  if (LIDERANCA.has(ator.perfil) && d.situacaoRevisao !== "VIGENTE") return false;
  if (ctx.obras === null) return true;
  if (d.escopo === "EMPRESA") return true;
  if (d.escopo === "UNIDADE") return !!d.unidadeId && (ctx.unidades ?? []).includes(d.unidadeId);
  if (d.escopo === "OBRA") return !!d.obraId && ctx.obras.includes(d.obraId);
  return false;
}

/** Checagem de acesso a um documento da Central (usada na tela, no link compartilhado e no download). */
export async function podeVerDocumentoCentral(ator: Ator, documentoId: string) {
  const d = await db.query.documentos.findFirst({ where: eq(schema.documentos.id, documentoId), with: { categoria: true } });
  if (!d || d.tipo !== "CENTRAL") return { d: null, ok: false };
  // anexos seguem o documento principal
  const principal = d.anexoDeId ? await db.query.documentos.findFirst({ where: eq(schema.documentos.id, d.anexoDeId), with: { categoria: true } }) : d;
  if (!principal) return { d, ok: false };
  const ok = permiteDoc(ator, principal, principal.categoria ?? undefined, await contextoEscopo(ator));
  return { d: { ...d, categoria: principal.categoria }, ok };
}

export type FiltroCentral = { categoria?: string; obra?: string; situacao?: string; busca?: string };

/** Uma linha por documento (série): a vigente e, se houver, a revisão em andamento. */
export async function listarCentral(ator: Ator, f: FiltroCentral = {}) {
  exigir(ator, "documento.central");
  const [cats, ctx] = await Promise.all([categorias(), contextoEscopo(ator)]);
  const catMap = new Map(cats.map((c) => [c.id, c]));
  const docs = await db.query.documentos.findMany({
    where: and(eq(schema.documentos.tipo, "CENTRAL"), isNull(schema.documentos.anexoDeId), f.categoria ? eq(schema.documentos.categoriaId, f.categoria) : undefined, f.obra ? eq(schema.documentos.obraId, f.obra) : undefined),
    with: { obra: true, unidade: true },
    orderBy: desc(schema.documentos.enviadoEm),
  });
  const visiveis = docs.filter((d) => permiteDoc(ator, d, catMap.get(d.categoriaId ?? ""), ctx));
  const porSerie = new Map<string, { vigente: (typeof visiveis)[number] | null; emRevisao: (typeof visiveis)[number] | null; ultima: (typeof visiveis)[number] }>();
  for (const d of visiveis) {
    const k = d.serieId ?? d.id;
    const g = porSerie.get(k) ?? { vigente: null, emRevisao: null, ultima: d };
    if (d.situacaoRevisao === "VIGENTE") g.vigente = d;
    if (d.situacaoRevisao === "EM_REVISAO" && !g.emRevisao) g.emRevisao = d;
    porSerie.set(k, g);
  }
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return [...porSerie.entries()].map(([serieId, g]) => ({ serieId, ...g, principal: g.vigente ?? g.emRevisao ?? g.ultima, categoria: catMap.get((g.vigente ?? g.ultima).categoriaId ?? "")! }))
    .filter((x) => !f.situacao || (f.situacao === "VIGENTE" ? !!x.vigente : f.situacao === "EM_REVISAO" ? !!x.emRevisao : x.principal.situacaoRevisao === f.situacao))
    .filter((x) => !f.busca || norm(`${x.principal.titulo} ${x.principal.descricao}`).includes(norm(f.busca)))
    .sort((a, b) => (a.categoria?.ordem ?? 0) - (b.categoria?.ordem ?? 0) || (a.principal.titulo ?? "").localeCompare(b.principal.titulo ?? ""));
}

export async function serieCentral(ator: Ator, serieId: string) {
  exigir(ator, "documento.central");
  const docs = await db.query.documentos.findMany({
    where: and(eq(schema.documentos.tipo, "CENTRAL"), eq(schema.documentos.serieId, serieId)),
    with: { categoria: true, obra: true, unidade: true },
    orderBy: desc(schema.documentos.enviadoEm),
  });
  const revisoes = docs.filter((d) => !d.anexoDeId);
  if (!revisoes.length) return null;
  const ctx = await contextoEscopo(ator);
  const visiveis = revisoes.filter((d) => permiteDoc(ator, d, d.categoria ?? undefined, ctx));
  if (!visiveis.length) return null;
  const ids = new Set(visiveis.map((d) => d.id));
  const usuarios = await db.query.usuarios.findMany({ where: inArray(schema.usuarios.id, [...new Set(docs.flatMap((d) => [d.enviadoPorId, d.aprovadoPorId, d.conferidoPorId]).filter(Boolean) as string[])].concat("—")) });
  const nome = (id: string | null) => usuarios.find((u) => u.id === id)?.nome ?? null;
  return {
    categoria: revisoes[0].categoria!, revisoes: visiveis.map((d) => ({ ...d, enviadoPorNome: nome(d.enviadoPorId), aprovadoPorNome: nome(d.aprovadoPorId), conferidoPorNome: nome(d.conferidoPorId), anexos: docs.filter((a) => a.anexoDeId === d.id) })),
    vigente: visiveis.find((d) => d.situacaoRevisao === "VIGENTE") ?? null,
    emRevisao: visiveis.find((d) => d.situacaoRevisao === "EM_REVISAO") ?? null,
    todasVisiveis: ids.size === revisoes.length,
  };
}

export type DadosDocumento = {
  categoriaId: string; escopo: "EMPRESA" | "UNIDADE" | "OBRA" | "COLABORADOR"; empresaId?: string | null; unidadeId?: string | null; obraId?: string | null; colaboradorId?: string | null;
  titulo: string; setor?: string | null; revisao: string; emitidoEm?: Date | null; proximaRevisao?: Date | null; validoAte?: Date | null; observacao?: string | null;
};

async function salvar(ator: Ator, chave: string, arquivo: Parte[]) {
  const { salvarArquivo } = await import("./documentos");
  return salvarArquivo(chave, { nome: "documento.pdf", tipo: "application/pdf", bytes: await juntarEmPdf(arquivo) }, { limite: 25 * 1024 * 1024 });
}

function validar(d: DadosDocumento) {
  if (!d.titulo?.trim()) throw new Error("Informe o título.");
  if (!d.revisao?.trim()) throw new Error("Informe a revisão (ex.: 00, 01, A).");
  if (!["EMPRESA", "UNIDADE", "OBRA", "COLABORADOR"].includes(d.escopo)) throw new Error("Escolha o escopo.");
  if (d.escopo === "UNIDADE" && !d.unidadeId) throw new Error("Escolha a unidade.");
  if (d.escopo === "OBRA" && !d.obraId) throw new Error("Escolha a obra.");
  if (d.escopo === "COLABORADOR" && !d.colaboradorId) throw new Error("Escolha o funcionário.");
}

/** Cadastra um documento novo (revisão inicial, aguardando aprovação). */
export async function criarDocumentoCentral(ator: Ator, d: DadosDocumento, arquivo: Parte[]) {
  exigir(ator, "documento.gerir");
  validar(d);
  const cat = await db.query.documentoCategorias.findFirst({ where: eq(schema.documentoCategorias.id, d.categoriaId) });
  if (!cat?.ativo) throw new Error("Categoria inválida.");
  if (!categoriaPermite(ator, cat)) throw new Error("Seu perfil não tem acesso a esta categoria.");
  const serieId = crypto.randomUUID();
  const caminho = await salvar(ator, `central-${serieId}`, arquivo);
  const [doc] = await db.insert(schema.documentos).values({
    tipo: "CENTRAL", descricao: d.titulo.trim(), titulo: d.titulo.trim(), categoriaId: cat.id, escopo: d.escopo,
    empresaId: d.empresaId || null, unidadeId: d.escopo === "UNIDADE" ? d.unidadeId : null, obraId: d.escopo === "OBRA" ? d.obraId : null,
    colaboradorId: d.escopo === "COLABORADOR" ? d.colaboradorId : null, setor: d.setor?.trim() || null, revisao: d.revisao.trim(),
    emitidoEm: d.emitidoEm ?? null, proximaRevisao: d.proximaRevisao ?? null, validoAte: d.validoAte ?? null, observacao: d.observacao?.trim() || null,
    situacaoRevisao: "EM_REVISAO", serieId, arquivoPath: caminho, arquivoNome: `${cat.codigo}-${d.revisao.trim()}.pdf`, enviadoPorId: ator.id,
  }).returning();
  await auditar(ator, "central.documento_criado", "documento", doc.id, { categoria: cat.codigo, escopo: d.escopo, serieId });
  return doc;
}

/** Nova revisão: entra em revisão; a vigente continua disponível até a aprovação. */
export async function novaRevisao(ator: Ator, serieId: string, d: Omit<DadosDocumento, "categoriaId" | "escopo">, arquivo: Parte[]) {
  exigir(ator, "documento.gerir");
  const base = await db.query.documentos.findFirst({ where: and(eq(schema.documentos.serieId, serieId), isNull(schema.documentos.anexoDeId)), orderBy: desc(schema.documentos.enviadoEm), with: { categoria: true } });
  if (!base || base.tipo !== "CENTRAL") throw new Error("Documento não encontrado.");
  if (!categoriaPermite(ator, base.categoria!)) throw new Error("Seu perfil não tem acesso a esta categoria.");
  const andamento = await db.query.documentos.findFirst({ where: and(eq(schema.documentos.serieId, serieId), eq(schema.documentos.situacaoRevisao, "EM_REVISAO")) });
  if (andamento) throw new Error(`Já existe a revisão ${andamento.revisao} em andamento. Aprove ou devolva antes.`);
  if (!d.revisao?.trim()) throw new Error("Informe a revisão.");
  const caminho = await salvar(ator, `central-${serieId}`, arquivo);
  const [doc] = await db.insert(schema.documentos).values({
    tipo: "CENTRAL", descricao: (d.titulo || base.titulo || "").trim(), titulo: (d.titulo || base.titulo || "").trim(), categoriaId: base.categoriaId, escopo: base.escopo,
    empresaId: base.empresaId, unidadeId: base.unidadeId, obraId: base.obraId, colaboradorId: base.colaboradorId, setor: d.setor?.trim() || base.setor,
    revisao: d.revisao.trim(), emitidoEm: d.emitidoEm ?? null, proximaRevisao: d.proximaRevisao ?? null, validoAte: d.validoAte ?? null, observacao: d.observacao?.trim() || null,
    situacaoRevisao: "EM_REVISAO", serieId, arquivoPath: caminho, arquivoNome: `${base.categoria!.codigo}-${d.revisao.trim()}.pdf`, enviadoPorId: ator.id,
  }).returning();
  await auditar(ator, "central.revisao_enviada", "documento", doc.id, { serieId, revisao: d.revisao });
  return doc;
}

export async function aprovarRevisao(ator: Ator, documentoId: string) {
  exigir(ator, "documento.gerir");
  const d = await db.query.documentos.findFirst({ where: eq(schema.documentos.id, documentoId), with: { categoria: true } });
  if (!d || d.tipo !== "CENTRAL" || d.situacaoRevisao !== "EM_REVISAO") throw new Error("Revisão não encontrada ou já decidida.");
  if (!categoriaPermite(ator, d.categoria!)) throw new Error("Seu perfil não tem acesso a esta categoria.");
  if (d.categoria!.aprovadorDiferente && d.enviadoPorId === ator.id) throw new Error("Esta categoria exige que a aprovação seja feita por outra pessoa (não quem enviou).");
  const agora = new Date();
  await db.update(schema.documentos).set({ situacaoRevisao: "OBSOLETO" })
    .where(and(eq(schema.documentos.serieId, d.serieId!), eq(schema.documentos.situacaoRevisao, "VIGENTE")));
  await db.update(schema.documentos).set({ situacaoRevisao: "VIGENTE", aprovadoPorId: ator.id, aprovadoEm: agora }).where(eq(schema.documentos.id, d.id));
  await auditar(ator, "central.revisao_aprovada", "documento", d.id, { serieId: d.serieId, revisao: d.revisao });
}

export async function devolverRevisao(ator: Ator, documentoId: string, motivo: string) {
  exigir(ator, "documento.gerir");
  if (!motivo.trim()) throw new Error("Informe o motivo.");
  const d = await db.query.documentos.findFirst({ where: eq(schema.documentos.id, documentoId) });
  if (!d || d.tipo !== "CENTRAL" || d.situacaoRevisao !== "EM_REVISAO") throw new Error("Revisão não encontrada ou já decidida.");
  await db.update(schema.documentos).set({ situacaoRevisao: "DEVOLVIDA", observacao: motivo.trim() }).where(eq(schema.documentos.id, d.id));
  await auditar(ator, "central.revisao_devolvida", "documento", d.id, { motivo });
}

/** Anexo complementar ou versão assinada de uma revisão. */
export async function anexarCentral(ator: Ator, documentoId: string, papel: "ANEXO" | "ASSINADA", arquivo: Parte[], descricao?: string) {
  exigir(ator, "documento.gerir");
  const d = await db.query.documentos.findFirst({ where: eq(schema.documentos.id, documentoId) });
  if (!d || d.tipo !== "CENTRAL" || d.anexoDeId) throw new Error("Documento não encontrado.");
  const caminho = await salvar(ator, `central-${d.serieId}`, arquivo);
  const [a] = await db.insert(schema.documentos).values({
    tipo: "CENTRAL", descricao: descricao?.trim() || (papel === "ASSINADA" ? `Versão assinada — revisão ${d.revisao}` : "Anexo"), titulo: d.titulo, categoriaId: d.categoriaId,
    escopo: d.escopo, empresaId: d.empresaId, unidadeId: d.unidadeId, obraId: d.obraId, colaboradorId: d.colaboradorId, serieId: d.serieId, anexoDeId: d.id, papelAnexo: papel,
    arquivoPath: caminho, arquivoNome: `${papel === "ASSINADA" ? "assinada" : "anexo"}-${d.revisao}.pdf`, enviadoPorId: ator.id,
  }).returning();
  await auditar(ator, papel === "ASSINADA" ? "central.versao_assinada" : "central.anexo", "documento", d.id, { anexoId: a.id });
  return a;
}

export async function registrarConferenciaCentral(ator: Ator, documentoId: string) {
  if (!pode(ator, "documento.conferir")) exigir(ator, "documento.gerir");
  const d = await db.query.documentos.findFirst({ where: eq(schema.documentos.id, documentoId) });
  if (!d || d.tipo !== "CENTRAL") throw new Error("Documento não encontrado.");
  await db.update(schema.documentos).set({ status: "CONFERIDO", conferidoPorId: ator.id, conferidoEm: new Date() }).where(eq(schema.documentos.id, d.id));
  await auditar(ator, "central.conferencia", "documento", d.id, {});
}

// ---------------------------------------------------------------- categorias (administrador)
export async function salvarCategoria(ator: Ator, d: { id?: string; codigo: string; nome: string; sensivel: boolean; perfis: string[]; aprovadorDiferente: boolean; ativo: boolean }) {
  if (ator.perfil !== "ADMIN") throw new Error("Só o administrador gerencia categorias.");
  const codigo = d.codigo.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  if (!codigo || !d.nome.trim()) throw new Error("Informe código e nome.");
  const perfis = [...new Set(["ADMIN", ...d.perfis])];
  if (d.id) await db.update(schema.documentoCategorias).set({ nome: d.nome.trim(), sensivel: d.sensivel, perfis, aprovadorDiferente: d.aprovadorDiferente, ativo: d.ativo }).where(eq(schema.documentoCategorias.id, d.id));
  else await db.insert(schema.documentoCategorias).values({ codigo, nome: d.nome.trim(), sensivel: d.sensivel, perfis, aprovadorDiferente: d.aprovadorDiferente, ordem: 50 });
  await auditar(ator, "central.categoria", "documento_categoria", d.id ?? codigo, { perfis, sensivel: d.sensivel });
}
