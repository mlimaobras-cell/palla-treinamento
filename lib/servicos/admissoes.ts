// Admissão (Etapa 2): link individual → documentos pelo celular → conferência → exame admissional (só o ASO) → contratação.
// Situações: LINK_ENVIADO → DOCUMENTOS_EM_ENVIO → EM_CONFERENCIA → EXAME_AGENDADO → APTO | INAPTO → CONTRATADO | CANCELADA.
// Os documentos usam o mesmo módulo do dossiê admissional (tabela documentos, tipo ADMISSIONAL): enquanto a admissão
// está em andamento ficam ligados só à admissão; na contratação passam para o vínculo do funcionário.
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { cifrarCpf, cifrarTexto, cpfValido, decifrarCpf, hashCpf, sha256, somenteDigitos, tokenConvite } from "@/lib/cripto";
import { fmtData } from "@/lib/formato";
import { juntarEmPdf, type Parte } from "@/lib/pdf-fotos";
import { exigir, pode, type Ator } from "@/lib/permissoes";
import { VERSAO_AVISO_PRIVACIDADE } from "./cadastro";

type StatusAdmissao = (typeof schema.statusAdmissaoEnum.enumValues)[number];

export const SITUACAO_ADMISSAO: Record<StatusAdmissao, { rotulo: string; cor: string }> = {
  LINK_ENVIADO: { rotulo: "Link enviado", cor: "cinza" },
  DOCUMENTOS_EM_ENVIO: { rotulo: "Documentos em envio", cor: "amarelo" },
  EM_CONFERENCIA: { rotulo: "Em conferência", cor: "azul" },
  EXAME_AGENDADO: { rotulo: "Exame agendado", cor: "azul" },
  APTO: { rotulo: "Apto", cor: "verde" },
  INAPTO: { rotulo: "Inapto", cor: "vermelho" },
  CONTRATADO: { rotulo: "Contratado", cor: "verde" },
  CANCELADA: { rotulo: "Cancelada", cor: "cinza" },
};
export const TIPOS_CONTRATACAO: Record<string, string> = { CLT: "CLT (prazo indeterminado)", EXPERIENCIA: "CLT com contrato de experiência", TEMPORARIO: "Temporário" };
export const SITUACAO_ITEM = {
  PENDENTE: { rotulo: "Pendente", cor: "cinza" },
  RECEBIDO: { rotulo: "Recebido – em análise", cor: "azul" },
  APROVADO: { rotulo: "Aprovado", cor: "verde" },
  CORRECAO: { rotulo: "Correção solicitada", cor: "vermelho" },
} as const;
export type SituacaoItemAdm = keyof typeof SITUACAO_ITEM;

const FINAIS: StatusAdmissao[] = ["CONTRATADO", "CANCELADA"];
const FASE_DOCUMENTOS: StatusAdmissao[] = ["LINK_ENVIADO", "DOCUMENTOS_EM_ENVIO", "EM_CONFERENCIA"];
export const PRAZO_LINK_PADRAO_DIAS = 7;

const baseUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const urlAdmissao = (token: string) => `${baseUrl()}/admissao/${token}`;

async function evento(admissaoId: string, de: string | null, para: string, ator: Pick<Ator, "id" | "nome"> | null, motivo?: string | null) {
  await db.insert(schema.admissaoEventos).values({ admissaoId, de, para, porNome: ator?.nome ?? "Candidato (link)", porUsuarioId: ator?.id ?? null, motivo: motivo ?? null });
}

async function mudarStatus(admissaoId: string, de: StatusAdmissao, para: StatusAdmissao, ator: Pick<Ator, "id" | "nome"> | null, motivo?: string | null) {
  if (de === para) return;
  // só muda se ainda estiver no estado esperado (evita corrida entre duas abas)
  const r = await db.update(schema.admissoes).set({ status: para, atualizadoEm: new Date() })
    .where(and(eq(schema.admissoes.id, admissaoId), eq(schema.admissoes.status, de))).returning({ id: schema.admissoes.id });
  if (r.length) await evento(admissaoId, de, para, ator, motivo);
}

async function empresaPadrao() {
  const e = await db.query.empresas.findFirst({ where: eq(schema.empresas.propria, true) }) ?? await db.query.empresas.findFirst();
  if (!e) throw new Error("Cadastre a empresa antes de iniciar admissões.");
  return e.id;
}

// ---------------------------------------------------------------- Criação e link

export async function criarAdmissao(ator: Ator, d: {
  candidaturaId?: string | null; nome?: string; cpf?: string; telefone?: string; email?: string;
  funcaoId?: string | null; obraId?: string | null; empresaId?: string | null; tipoContratacao?: string; validadeDias?: number;
}) {
  exigir(ator, "admissao.gerir");
  let pessoaId: string;
  let funcaoId = d.funcaoId || null;
  if (d.candidaturaId) {
    const ja = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.candidaturaId, d.candidaturaId) });
    if (ja) return { admissao: ja, url: null, existente: true as const };
    const c = await db.query.candidaturas.findFirst({ where: eq(schema.candidaturas.id, d.candidaturaId) });
    if (!c) throw new Error("Candidatura não encontrada.");
    if (c.status !== "APROVADA") throw new Error("Só candidaturas aprovadas para admissão podem iniciar a admissão.");
    pessoaId = c.pessoaId;
    funcaoId = funcaoId ?? c.funcaoId;
  } else {
    const nome = (d.nome ?? "").trim();
    const cpf = somenteDigitos(d.cpf ?? "");
    if (nome.length < 5) throw new Error("Informe o nome completo.");
    if (!cpfValido(cpf)) throw new Error("CPF inválido.");
    const hash = hashCpf(cpf);
    const p = await db.query.pessoas.findFirst({ where: eq(schema.pessoas.cpfHash, hash) });
    if (p) {
      pessoaId = p.id;
      if (d.telefone) await db.update(schema.pessoas).set({ telefone: d.telefone }).where(eq(schema.pessoas.id, p.id));
    } else {
      const [np] = await db.insert(schema.pessoas).values({
        nome, cpfCifrado: cifrarCpf(cpf), cpfHash: hash, cpfFinal: cpf.slice(-2), telefone: d.telefone || null, email: d.email || null,
      }).returning();
      pessoaId = np.id;
    }
  }
  if (!funcaoId) throw new Error("Informe a função.");
  const emAndamento = await db.query.admissoes.findFirst({
    where: and(eq(schema.admissoes.pessoaId, pessoaId), sql`${schema.admissoes.status} not in ('CONTRATADO','CANCELADA')`),
  });
  if (emAndamento) throw new Error("Esta pessoa já tem uma admissão em andamento.");
  const [a] = await db.insert(schema.admissoes).values({
    pessoaId, candidaturaId: d.candidaturaId || null, funcaoId, obraId: d.obraId || null,
    empresaId: d.empresaId || (await empresaPadrao()), tipoContratacao: d.tipoContratacao && TIPOS_CONTRATACAO[d.tipoContratacao] ? d.tipoContratacao : "CLT",
    criadoPorId: ator.id,
  }).returning();
  await evento(a.id, null, "LINK_ENVIADO", ator, d.candidaturaId ? "Admissão iniciada a partir da candidatura" : "Admissão iniciada pelo RH");
  if (d.candidaturaId) {
    await db.insert(schema.candidaturaEventos).values({ candidaturaId: d.candidaturaId, de: "APROVADA", para: "ADMISSAO_INICIADA", porNome: ator.nome, porUsuarioId: ator.id, motivo: "Admissão iniciada" });
  }
  await auditar(ator, "admissao.criada", "admissao", a.id, { candidaturaId: d.candidaturaId ?? null });
  const { url } = await emitirLink(ator, a.id, d.validadeDias);
  return { admissao: a, url, existente: false as const };
}

/** Gera um link novo (revoga os anteriores ainda ativos). Devolve a URL completa uma única vez: o banco só guarda o hash. */
export async function emitirLink(ator: Ator, admissaoId: string, validadeDias = PRAZO_LINK_PADRAO_DIAS) {
  exigir(ator, "admissao.gerir");
  const a = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, admissaoId) });
  if (!a) throw new Error("Admissão não encontrada.");
  if (FINAIS.includes(a.status)) throw new Error("Admissão encerrada: não é possível emitir link.");
  const dias = Math.min(Math.max(Math.round(validadeDias || PRAZO_LINK_PADRAO_DIAS), 1), 30);
  const reemissao = await db.update(schema.admissaoLinks).set({ revogadoEm: new Date(), motivoRevogacao: "Substituído por um link novo" })
    .where(and(eq(schema.admissaoLinks.admissaoId, admissaoId), isNull(schema.admissaoLinks.revogadoEm))).returning({ id: schema.admissaoLinks.id });
  const token = tokenConvite();
  const expiraEm = new Date(Date.now() + dias * 86400_000);
  const [l] = await db.insert(schema.admissaoLinks).values({ admissaoId, tokenHash: sha256(token), tokenCifrado: cifrarTexto(token), expiraEm, criadoPorId: ator.id }).returning();
  await auditar(ator, reemissao.length ? "admissao.link_reemitido" : "admissao.link_emitido", "admissao", admissaoId, { linkId: l.id, dias });
  return { url: urlAdmissao(token), token, link: l };
}

/** Link ativo (para mensagens de correção/lembrete). null se não houver link válido: aí é preciso reemitir. */
export async function linkAtivo(admissaoId: string, agora = new Date()) {
  const l = await db.query.admissaoLinks.findFirst({
    where: and(eq(schema.admissaoLinks.admissaoId, admissaoId), isNull(schema.admissaoLinks.revogadoEm)), orderBy: desc(schema.admissaoLinks.criadoEm),
  });
  if (!l?.tokenCifrado || l.expiraEm < agora) return null;
  return { url: urlAdmissao(decifrarCpf(l.tokenCifrado)), expiraEm: l.expiraEm };
}

export async function revogarLink(ator: Ator, linkId: string, motivo: string) {
  exigir(ator, "admissao.gerir");
  if (!motivo.trim()) throw new Error("Informe o motivo da revogação.");
  const r = await db.update(schema.admissaoLinks).set({ revogadoEm: new Date(), motivoRevogacao: motivo.trim() })
    .where(and(eq(schema.admissaoLinks.id, linkId), isNull(schema.admissaoLinks.revogadoEm))).returning();
  if (!r.length) throw new Error("Link não encontrado ou já revogado.");
  await auditar(ator, "admissao.link_revogado", "admissao", r[0].admissaoId, { linkId, motivo });
}

export type ResultadoToken =
  | { ok: true; admissao: typeof schema.admissoes.$inferSelect; link: typeof schema.admissaoLinks.$inferSelect; pessoa: typeof schema.pessoas.$inferSelect }
  | { ok: false; motivo: "INVALIDO" | "VENCIDO" | "REVOGADO" | "ENCERRADA" };

/** Validação no servidor a cada acesso: token existe, não venceu, não foi revogado e a admissão segue aberta. */
export async function validarToken(token: string, agora = new Date()): Promise<ResultadoToken> {
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(token)) return { ok: false, motivo: "INVALIDO" };
  const link = await db.query.admissaoLinks.findFirst({ where: eq(schema.admissaoLinks.tokenHash, sha256(token)) });
  if (!link) return { ok: false, motivo: "INVALIDO" };
  if (link.revogadoEm) return { ok: false, motivo: "REVOGADO" };
  if (link.expiraEm < agora) return { ok: false, motivo: "VENCIDO" };
  const admissao = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, link.admissaoId) });
  if (!admissao || FINAIS.includes(admissao.status)) return { ok: false, motivo: "ENCERRADA" };
  const pessoa = await db.query.pessoas.findFirst({ where: eq(schema.pessoas.id, admissao.pessoaId) });
  if (!pessoa) return { ok: false, motivo: "INVALIDO" };
  await db.update(schema.admissaoLinks).set({ ultimoAcessoEm: agora }).where(eq(schema.admissaoLinks.id, link.id));
  return { ok: true, admissao, link, pessoa };
}

export async function aceitarAviso(admissaoId: string) {
  await db.update(schema.admissoes).set({ avisoAceitoEm: new Date(), avisoPrivacidadeVersao: VERSAO_AVISO_PRIVACIDADE })
    .where(and(eq(schema.admissoes.id, admissaoId), isNull(schema.admissoes.avisoAceitoEm)));
}

// ---------------------------------------------------------------- Checklist e documentos

const aplica = (lista: string[] | null | undefined, valor: string) => !lista || lista.length === 0 || lista.includes(valor);

/** Itens da admissão (por função e tipo de contratação), com a versão mais recente e o histórico de cada um. */
export async function checklistAdmissao(admissaoId: string) {
  const a = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, admissaoId), with: { funcao: true } });
  if (!a) throw new Error("Admissão não encontrada.");
  const [itens, docs] = await Promise.all([
    db.query.itensAdmissionais.findMany({ where: eq(schema.itensAdmissionais.ativo, true), orderBy: (i, { asc }) => asc(i.ordem) }),
    db.query.documentos.findMany({ where: and(eq(schema.documentos.admissaoId, admissaoId), eq(schema.documentos.tipo, "ADMISSIONAL")), orderBy: desc(schema.documentos.enviadoEm) }),
  ]);
  const linhas = itens
    .filter((i) => i.quemEnvia === "COLABORADOR" && aplica(i.funcoesCodigos, a.funcao.codigo) && aplica(i.tiposContratacao, a.tipoContratacao))
    .map((item) => {
      const versoes = docs.filter((d) => d.itemAdmissionalId === item.id);
      const atual = versoes[0] ?? null;
      const situacao: SituacaoItemAdm = !atual ? "PENDENTE" : atual.status === "CONFERIDO" ? "APROVADO" : atual.status === "REJEITADO" ? "CORRECAO" : "RECEBIDO";
      return { item, atual, versoes, situacao };
    });
  const obrig = linhas.filter((l) => l.item.obrigatorio);
  return {
    admissao: a, linhas,
    obrigatorios: obrig.length,
    enviados: obrig.filter((l) => l.situacao === "RECEBIDO" || l.situacao === "APROVADO").length,
    aprovados: obrig.filter((l) => l.situacao === "APROVADO").length,
    correcoes: linhas.filter((l) => l.situacao === "CORRECAO").length,
  };
}

/** Avança sozinho na fase de documentos: 1º envio → "em envio"; todos os obrigatórios enviados → "em conferência"; correção → volta a "em envio". */
async function recalcularFaseDocumentos(admissaoId: string, ator: Pick<Ator, "id" | "nome"> | null) {
  const c = await checklistAdmissao(admissaoId);
  const st = c.admissao.status;
  if (!FASE_DOCUMENTOS.includes(st)) return st;
  const algumEnvio = c.linhas.some((l) => l.atual);
  const completo = c.enviados === c.obrigatorios && c.correcoes === 0;
  const alvo: StatusAdmissao = completo ? "EM_CONFERENCIA" : algumEnvio ? "DOCUMENTOS_EM_ENVIO" : "LINK_ENVIADO";
  await mudarStatus(admissaoId, st, alvo, ator, completo ? "Todos os documentos obrigatórios enviados" : c.correcoes ? "Correção solicitada" : null);
  return alvo;
}

/** Envio pelo link (candidato) ou pela equipe. Fotos e PDFs viram um único PDF. A equipe registra já aprovado. */
export async function enviarDocumentoAdmissao(
  quem: { tipo: "LINK"; admissaoId: string } | { tipo: "EQUIPE"; ator: Ator; admissaoId: string },
  itemId: string, partes: Parte[], nomeOriginal: string,
) {
  const ator = quem.tipo === "EQUIPE" ? quem.ator : null;
  if (ator) exigir(ator, "admissao.gerir");
  const a = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, quem.admissaoId) });
  if (!a || FINAIS.includes(a.status)) throw new Error("Admissão encerrada.");
  if (quem.tipo === "LINK" && !a.avisoAceitoEm) throw new Error("Leia e aceite o aviso de privacidade antes de enviar.");
  const c = await checklistAdmissao(a.id);
  const linha = c.linhas.find((l) => l.item.id === itemId);
  if (!linha) throw new Error("Este documento não faz parte da sua admissão.");
  if (linha.situacao === "APROVADO" && quem.tipo === "LINK") throw new Error("Este documento já foi aprovado pelo RH.");
  const pdf = await juntarEmPdf(partes);
  const { salvarArquivo } = await import("./documentos");
  const caminho = await salvarArquivo(`admissao-${a.id}`, { nome: "documento.pdf", tipo: "application/pdf", bytes: pdf }, { limite: 15 * 1024 * 1024 });
  const [doc] = await db.insert(schema.documentos).values({
    admissaoId: a.id, colaboradorId: null, tipo: "ADMISSIONAL", descricao: linha.item.nome, itemAdmissionalId: itemId,
    arquivoPath: caminho, arquivoNome: `${linha.item.codigo}-v${linha.versoes.length + 1}.pdf`,
    observacao: partes.length > 1 ? `${partes.length} arquivos juntados em um PDF (${nomeOriginal.slice(0, 80)})` : null,
    ...(ator ? { status: "CONFERIDO" as const, conferidoPorId: ator.id, conferidoEm: new Date() } : {}),
  }).returning();
  await auditar(ator, "admissao.documento_enviado", "documento", doc.id, { admissaoId: a.id, item: linha.item.codigo, versao: linha.versoes.length + 1, partes: partes.length, por: quem.tipo });
  await recalcularFaseDocumentos(a.id, ator);
  return doc;
}

/** Conferência pelo RH. Correção exige motivo, volta o item para o candidato e devolve a admissão a "documentos em envio". */
export async function conferirDocumentoAdmissao(ator: Ator, documentoId: string, aprovado: boolean, motivo?: string | null) {
  exigir(ator, "admissao.gerir");
  const d = await db.query.documentos.findFirst({ where: eq(schema.documentos.id, documentoId) });
  if (!d?.admissaoId || d.tipo !== "ADMISSIONAL") throw new Error("Documento não encontrado.");
  if (!aprovado && !motivo?.trim()) throw new Error("Explique o que precisa ser corrigido (o candidato vê esse motivo).");
  await db.update(schema.documentos).set({
    status: aprovado ? "CONFERIDO" : "REJEITADO", observacao: aprovado ? d.observacao : motivo!.trim(), conferidoPorId: ator.id, conferidoEm: new Date(),
  }).where(eq(schema.documentos.id, documentoId));
  await auditar(ator, aprovado ? "admissao.documento_aprovado" : "admissao.correcao_solicitada", "documento", documentoId, { admissaoId: d.admissaoId, motivo: motivo ?? null });
  await recalcularFaseDocumentos(d.admissaoId, ator);
  return { admissaoId: d.admissaoId };
}

// ---------------------------------------------------------------- Exame admissional e ASO

export async function agendarExame(ator: Ator, admissaoId: string, d: { clinica: string; endereco?: string; dataHora: Date }) {
  exigir(ator, "admissao.gerir");
  const a = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, admissaoId) });
  if (!a || FINAIS.includes(a.status)) throw new Error("Admissão encerrada.");
  if (a.status === "APTO") throw new Error("O ASO já foi registrado como apto.");
  if (!d.clinica.trim()) throw new Error("Informe a clínica.");
  if (Number.isNaN(d.dataHora.getTime())) throw new Error("Informe a data e o horário do exame.");
  await db.update(schema.examesAdmissionais).set({ situacao: "CANCELADO", observacao: "Reagendado" })
    .where(and(eq(schema.examesAdmissionais.admissaoId, admissaoId), eq(schema.examesAdmissionais.situacao, "AGENDADO")));
  const [e] = await db.insert(schema.examesAdmissionais).values({
    admissaoId, clinica: d.clinica.trim(), endereco: d.endereco?.trim() || null, dataHora: d.dataHora, registradoPorId: ator.id,
  }).returning();
  await mudarStatus(admissaoId, a.status, "EXAME_AGENDADO", ator, `${d.clinica.trim()} · ${fmtData(d.dataHora)}`);
  await auditar(ator, "admissao.exame_agendado", "admissao", admissaoId, { exameId: e.id });
  return e;
}

/** Registra só o ASO: apto/inapto e data (anexo opcional). Laudos e exames complementares não entram no sistema. */
export async function registrarAso(ator: Ator, exameId: string, d: { resultado: "APTO" | "INAPTO"; emitidoEm: Date; proximoExame?: Date | null; arquivo?: Parte | null }) {
  if (!pode(ator, "admissao.gerir") && !pode(ator, "sst.editar")) exigir(ator, "admissao.gerir");
  const e = await db.query.examesAdmissionais.findFirst({ where: eq(schema.examesAdmissionais.id, exameId) });
  if (!e) throw new Error("Exame não encontrado.");
  const a = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, e.admissaoId) });
  if (!a || FINAIS.includes(a.status)) throw new Error("Admissão encerrada.");
  if (d.resultado !== "APTO" && d.resultado !== "INAPTO") throw new Error("Informe a conclusão do ASO.");
  if (Number.isNaN(d.emitidoEm.getTime())) throw new Error("Informe a data do ASO.");
  let caminho: string | null = null;
  if (d.arquivo) {
    const { salvarArquivo } = await import("./documentos");
    caminho = await salvarArquivo(`admissao-${a.id}`, { nome: "aso.pdf", tipo: "application/pdf", bytes: await juntarEmPdf([d.arquivo]) });
  }
  const [doc] = await db.insert(schema.documentos).values({
    admissaoId: a.id, colaboradorId: null, tipo: "ASO", descricao: "ASO admissional", arquivoPath: caminho, arquivoNome: caminho ? "aso-admissional.pdf" : null,
    emitidoEm: d.emitidoEm, validoAte: d.proximoExame ?? null, asoTipoExame: "ADMISSIONAL", asoResultado: d.resultado,
    status: "CONFERIDO", conferidoPorId: ator.id, conferidoEm: new Date(),
  }).returning();
  await db.update(schema.examesAdmissionais).set({ situacao: "REALIZADO", resultado: d.resultado, asoEmitidoEm: d.emitidoEm, asoDocumentoId: doc.id })
    .where(eq(schema.examesAdmissionais.id, exameId));
  await mudarStatus(a.id, a.status, d.resultado, ator, `ASO de ${fmtData(d.emitidoEm)}`);
  await auditar(ator, "admissao.aso_registrado", "admissao", a.id, { exameId, resultado: d.resultado });
  return doc;
}

/** O que a liderança pode saber do ASO: só se está apto para a função. */
export async function aptoParaFuncao(colaboradorId: string): Promise<boolean | null> {
  const aso = await db.query.documentos.findFirst({
    where: and(eq(schema.documentos.colaboradorId, colaboradorId), eq(schema.documentos.tipo, "ASO"), eq(schema.documentos.status, "CONFERIDO")),
    orderBy: desc(schema.documentos.emitidoEm), columns: { asoResultado: true, validoAte: true },
  });
  if (!aso?.asoResultado) return null;
  if (aso.validoAte && aso.validoAte < new Date()) return false;
  return aso.asoResultado === "APTO";
}

// ---------------------------------------------------------------- Contratação (idempotente)

export async function contratar(ator: Ator, admissaoId: string, d: {
  dataRegistro: Date; matriculaRh: string; funcaoId: string; obraId: string; liderId?: string | null;
}) {
  exigir(ator, "admissao.gerir");
  if (Number.isNaN(d.dataRegistro?.getTime?.())) throw new Error("Informe a data efetiva de registro.");
  if (!d.matriculaRh.trim()) throw new Error("Informe a matrícula.");
  if (!d.funcaoId || !d.obraId) throw new Error("Informe a função e a obra.");

  const resultado = await db.transaction(async (tx) => {
    // trava a admissão: dois cliques (ou duas abas) esperam um pelo outro e o segundo encontra o vínculo já criado
    await tx.execute(sql`select id from admissoes where id = ${admissaoId} for update`);
    const a = await tx.query.admissoes.findFirst({ where: eq(schema.admissoes.id, admissaoId) });
    if (!a) throw new Error("Admissão não encontrada.");
    if (a.colaboradorId) return { colaboradorId: a.colaboradorId, novo: false };
    if (a.status !== "APTO") throw new Error("A contratação exige o ASO admissional registrado como apto.");
    const c = await checklistAdmissao(admissaoId);
    const faltam = c.linhas.filter((l) => l.item.obrigatorio && l.situacao !== "APROVADO");
    if (faltam.length) throw new Error(`Faltam documentos aprovados: ${faltam.map((l) => l.item.nome).join("; ")}.`);
    const p = await tx.query.pessoas.findFirst({ where: eq(schema.pessoas.id, a.pessoaId) });
    if (!p?.cpfHash || !p.cpfCifrado || !p.cpfFinal) throw new Error("A pessoa está sem CPF registrado.");

    const dados = {
      nome: p.nome, telefone: p.telefone, email: p.email, dataNascimento: p.dataNascimento,
      empresaId: a.empresaId, funcaoId: d.funcaoId, obraId: d.obraId, pessoaId: p.id, admissaoId: a.id,
      matriculaRh: d.matriculaRh.trim(), dataAdmissao: d.dataRegistro, desligadoEm: null,
      consentimentoLgpdEm: a.avisoAceitoEm, versaoAvisoPrivacidade: a.avisoPrivacidadeVersao,
    };
    // um único vínculo: se a pessoa já tem cadastro de funcionário (ex.: recontratação), vincula a ele
    const existente = await tx.query.colaboradores.findFirst({ where: eq(schema.colaboradores.cpfHash, p.cpfHash) });
    let colaboradorId: string;
    if (existente) {
      if (existente.admissaoId && existente.admissaoId !== a.id && !existente.desligadoEm) throw new Error("Esta pessoa já é funcionária ativa por outra admissão.");
      await tx.update(schema.colaboradores).set(dados).where(eq(schema.colaboradores.id, existente.id));
      colaboradorId = existente.id;
    } else {
      const [n] = await tx.insert(schema.colaboradores).values({ ...dados, cpfCifrado: p.cpfCifrado, cpfHash: p.cpfHash, cpfFinal: p.cpfFinal, origem: "ADMISSAO" }).returning();
      colaboradorId = n.id;
    }
    // documentos da admissão passam para o dossiê do funcionário (histórico de versões preservado)
    await tx.update(schema.documentos).set({ colaboradorId }).where(eq(schema.documentos.admissaoId, a.id));
    // conta de acesso: a do candidato vira conta de colaborador (mesmo CPF e senha)
    await tx.update(schema.usuarios).set({ perfil: "COLABORADOR", colaboradorId })
      .where(and(eq(schema.usuarios.pessoaId, p.id), eq(schema.usuarios.perfil, "CANDIDATO"), isNull(schema.usuarios.colaboradorId)));
    // alocação inicial (fecha a anterior, se houver)
    const agora = new Date();
    await tx.update(schema.alocacoes).set({ fim: agora }).where(and(eq(schema.alocacoes.colaboradorId, colaboradorId), isNull(schema.alocacoes.fim)));
    await tx.insert(schema.alocacoes).values({ colaboradorId, obraId: d.obraId, funcaoId: d.funcaoId, liderId: d.liderId || null, inicio: d.dataRegistro, motivo: "Contratação", criadoPorId: ator.id });
    await tx.update(schema.admissoes).set({
      colaboradorId, status: "CONTRATADO", dataRegistro: d.dataRegistro, matriculaRh: d.matriculaRh.trim(), funcaoId: d.funcaoId, obraId: d.obraId,
      liderId: d.liderId || null, contratadaPorId: ator.id, atualizadoEm: agora,
    }).where(eq(schema.admissoes.id, a.id));
    await tx.update(schema.admissaoLinks).set({ revogadoEm: agora, motivoRevogacao: "Admissão concluída" })
      .where(and(eq(schema.admissaoLinks.admissaoId, a.id), isNull(schema.admissaoLinks.revogadoEm)));
    await tx.insert(schema.admissaoEventos).values({ admissaoId: a.id, de: a.status, para: "CONTRATADO", porNome: ator.nome, porUsuarioId: ator.id, motivo: `Matrícula ${d.matriculaRh.trim()} · registro em ${fmtData(d.dataRegistro)}` });
    if (a.candidaturaId) {
      await tx.insert(schema.candidaturaEventos).values({ candidaturaId: a.candidaturaId, de: "APROVADA", para: "CONTRATADO", porNome: ator.nome, porUsuarioId: ator.id, motivo: "Admissão concluída" });
    }
    return { colaboradorId, novo: true };
  });

  // cronograma (matrícula pela matriz) gerado uma única vez: a marca é gravada de forma atômica antes de gerar
  const marca = await db.update(schema.admissoes).set({ cronogramaGeradoEm: new Date() })
    .where(and(eq(schema.admissoes.id, admissaoId), isNull(schema.admissoes.cronogramaGeradoEm))).returning({ id: schema.admissoes.id });
  let cursos = 0;
  if (marca.length) {
    const { matricularPelaMatriz } = await import("./cadastro");
    cursos = await matricularPelaMatriz(resultado.colaboradorId, ator);
    // datas sugeridas a partir da data de registro (o RH/SST ajusta depois)
    const { gerarCronograma, isoDia } = await import("./cronograma");
    await gerarCronograma(ator, resultado.colaboradorId, isoDia(d.dataRegistro), { somenteSemData: true });
    // próximo exame periódico pelo PCMSO, quando o RH não informou no ASO
    const aso = await db.query.documentos.findFirst({ where: and(eq(schema.documentos.admissaoId, admissaoId), eq(schema.documentos.tipo, "ASO")), orderBy: desc(schema.documentos.enviadoEm) });
    if (aso && !aso.validoAte) {
      const { sugerirProximoExame } = await import("./pcmso");
      const s = await sugerirProximoExame(resultado.colaboradorId, aso.emitidoEm).catch(() => null);
      if (s) await db.update(schema.documentos).set({ validoAte: s.data, pcmsoId: s.pcmsoId }).where(eq(schema.documentos.id, aso.id));
    }
  }
  if (resultado.novo) await auditar(ator, "admissao.contratado", "admissao", admissaoId, { colaboradorId: resultado.colaboradorId, cursos });
  return { ...resultado, cursos, cronogramaGerado: marca.length > 0 };
}

export async function cancelarAdmissao(ator: Ator, admissaoId: string, motivo: string) {
  exigir(ator, "admissao.gerir");
  if (!motivo.trim()) throw new Error("Informe o motivo do cancelamento.");
  const a = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, admissaoId) });
  if (!a) throw new Error("Admissão não encontrada.");
  if (FINAIS.includes(a.status)) throw new Error("Admissão já encerrada.");
  await db.update(schema.admissaoLinks).set({ revogadoEm: new Date(), motivoRevogacao: "Admissão cancelada" })
    .where(and(eq(schema.admissaoLinks.admissaoId, admissaoId), isNull(schema.admissaoLinks.revogadoEm)));
  await db.update(schema.admissoes).set({ motivoCancelamento: motivo.trim() }).where(eq(schema.admissoes.id, admissaoId));
  await mudarStatus(admissaoId, a.status, "CANCELADA", ator, motivo.trim());
  await auditar(ator, "admissao.cancelada", "admissao", admissaoId, { motivo });
}

// ---------------------------------------------------------------- Consultas

export async function listarAdmissoes(ator: Ator, filtro: { status?: string } = {}) {
  exigir(ator, "admissao.gerir");
  const st = filtro.status && filtro.status in SITUACAO_ADMISSAO ? (filtro.status as StatusAdmissao) : null;
  return db.query.admissoes.findMany({
    where: st ? eq(schema.admissoes.status, st) : undefined,
    with: { pessoa: true, funcao: true, obra: true },
    orderBy: desc(schema.admissoes.atualizadoEm),
    limit: 300,
  });
}

export async function fichaAdmissao(ator: Ator, id: string) {
  exigir(ator, "admissao.gerir");
  const a = await db.query.admissoes.findFirst({
    where: eq(schema.admissoes.id, id),
    with: {
      pessoa: true, funcao: true, obra: true, empresa: true, candidatura: true, colaborador: true, lider: true,
      links: { orderBy: desc(schema.admissaoLinks.criadoEm) },
      eventos: { orderBy: desc(schema.admissaoEventos.em) },
      exames: { orderBy: desc(schema.examesAdmissionais.criadoEm) },
    },
  });
  if (!a) throw new Error("Admissão não encontrada.");
  const aso = await db.query.documentos.findMany({ where: and(eq(schema.documentos.admissaoId, id), eq(schema.documentos.tipo, "ASO")), orderBy: desc(schema.documentos.enviadoEm) });
  await auditar(ator, "admissao.ficha_aberta", "admissao", id);
  return { ...a, asos: aso };
}

export const admissaoDaCandidatura = (candidaturaId: string) => db.query.admissoes.findFirst({ where: eq(schema.admissoes.candidaturaId, candidaturaId) });
