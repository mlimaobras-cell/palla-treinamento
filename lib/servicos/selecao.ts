// Seleção de candidatos ("Trabalhe na Palla").
// - O candidato entra com CPF (ou e-mail) e senha, preenche só dados de seleção (nada de documentos pessoais) e
//   responde ao questionário publicado para a função. A versão respondida fica gravada na candidatura.
// - A nota é só apoio: a decisão é do RH, registrada com nome, data e motivo no histórico.
// Toda leitura e escrita confere, no servidor, a quem a candidatura pertence (ator.pessoaId) ou a permissão do perfil.
import bcrypt from "bcryptjs";
import { and, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { Pergunta } from "@/db/schema";
import { auditar } from "@/lib/auditoria";
import { cifrarCpf, cpfValido, hashCpf, somenteDigitos } from "@/lib/cripto";
import { exigir, type Ator } from "@/lib/permissoes";

export const VERSAO_AVISO_CANDIDATOS = "candidatos-2026-11";

export const SITUACAO: Record<string, { rotulo: string; cor: "cinza" | "azul" | "amarelo" | "verde" | "vermelho" }> = {
  RASCUNHO: { rotulo: "Rascunho", cor: "cinza" },
  ENVIADA: { rotulo: "Enviada", cor: "azul" },
  EM_AVALIACAO: { rotulo: "Em avaliação", cor: "amarelo" },
  APROVADA: { rotulo: "Aprovada para admissão", cor: "verde" },
  REPROVADA: { rotulo: "Reprovada", cor: "vermelho" },
  BANCO_TALENTOS: { rotulo: "Banco de talentos", cor: "azul" },
  DESISTENTE: { rotulo: "Desistente", cor: "cinza" },
};

/** Mudanças permitidas pelo RH (a desistência é do candidato; o rascunho é dele também). */
const TRANSICOES_RH: Record<string, string[]> = {
  ENVIADA: ["EM_AVALIACAO", "APROVADA", "REPROVADA", "BANCO_TALENTOS"],
  EM_AVALIACAO: ["APROVADA", "REPROVADA", "BANCO_TALENTOS"],
  BANCO_TALENTOS: ["EM_AVALIACAO", "APROVADA", "REPROVADA"],
  REPROVADA: ["EM_AVALIACAO"],
  APROVADA: ["EM_AVALIACAO"],
};
export const transicoesRh = (de: string) => TRANSICOES_RH[de] ?? [];

const ATIVAS = ["RASCUNHO", "ENVIADA", "EM_AVALIACAO"] as const;

// ───────────────────────── cadastro e acesso do candidato

export const esquemaCandidato = z.object({
  nome: z.string().trim().min(5, "Informe o nome completo."),
  cpf: z.string().refine((v) => cpfValido(somenteDigitos(v)), "CPF inválido."),
  telefone: z.string().trim().refine((v) => somenteDigitos(v).length >= 10, "Informe o telefone (WhatsApp) com DDD."),
  email: z.string().trim().toLowerCase().optional().transform((v) => v || undefined)
    .refine((v) => !v || z.string().email().safeParse(v).success, "E-mail inválido."),
  senha: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres."),
  confirma: z.string(),
  aceite: z.literal(true, { message: "Para continuar, confirme a leitura do aviso de privacidade." }),
}).refine((d) => d.senha === d.confirma, { message: "A confirmação não confere com a senha.", path: ["confirma"] });

export async function cadastrarCandidato(entrada: z.input<typeof esquemaCandidato>, ip?: string | null) {
  const d = esquemaCandidato.parse(entrada);
  const cpf = somenteDigitos(d.cpf);
  const h = hashCpf(cpf);
  if (await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.cpfHash, h), columns: { id: true } })) {
    throw new Error("Este CPF já tem cadastro como colaborador da Palla. Entre com o CPF e a senha; se esqueceu, peça um link ao RH.");
  }
  const pessoaExistente = await db.query.pessoas.findFirst({ where: eq(schema.pessoas.cpfHash, h) });
  if (pessoaExistente && await db.query.usuarios.findFirst({ where: eq(schema.usuarios.pessoaId, pessoaExistente.id), columns: { id: true } })) {
    throw new Error("Este CPF já tem cadastro. Use \"Já tenho cadastro\" para entrar e continuar a sua candidatura.");
  }
  if (d.email && await db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, d.email), columns: { id: true } })) {
    throw new Error("Este e-mail já está em uso. Deixe o campo em branco para entrar só com o CPF, ou use outro e-mail.");
  }
  const r = await db.transaction(async (tx) => {
    const pessoa = pessoaExistente ?? (await tx.insert(schema.pessoas).values({
      nome: d.nome, cpfCifrado: cifrarCpf(cpf), cpfHash: h, cpfFinal: cpf.slice(-2), telefone: somenteDigitos(d.telefone), email: d.email ?? null,
    }).returning())[0];
    const [usuario] = await tx.insert(schema.usuarios).values({
      nome: d.nome, email: d.email ?? null, perfil: "CANDIDATO", pessoaId: pessoa.id, senhaHash: await bcrypt.hash(d.senha, 10),
    }).returning();
    const [cand] = await tx.insert(schema.candidaturas).values({
      pessoaId: pessoa.id, avisoPrivacidadeVersao: VERSAO_AVISO_CANDIDATOS, avisoAceitoEm: new Date(),
    }).returning();
    await tx.insert(schema.candidaturaEventos).values({ candidaturaId: cand.id, de: null, para: "RASCUNHO", porNome: d.nome, porUsuarioId: usuario.id, motivo: "Cadastro no portal" });
    return { pessoa, usuario, cand };
  });
  await auditar({ id: r.usuario.id, nome: d.nome }, "candidato.cadastro", "candidatura", r.cand.id, { aviso: VERSAO_AVISO_CANDIDATOS, ip: ip ?? null });
  return r;
}

// ───────────────────────── questionário

export async function versaoPublicadaDaFuncao(funcaoId: string | null) {
  if (!funcaoId) return null;
  const qs = await db.query.questionarios.findMany({ where: and(eq(schema.questionarios.funcaoId, funcaoId), eq(schema.questionarios.ativo, true)) });
  if (!qs.length) return null;
  return (await db.query.questionarioVersoes.findFirst({
    where: and(inArray(schema.questionarioVersoes.questionarioId, qs.map((q) => q.id)), eq(schema.questionarioVersoes.status, "PUBLICADA")),
    orderBy: desc(schema.questionarioVersoes.publicadaEm),
  })) ?? null;
}

/** Nota de 0 a 100 (só apoio) e se alguma resposta é eliminatória. Perguntas abertas não pontuam. */
export function calcularNota(perguntas: Pergunta[], respostas: Record<string, string | string[]>) {
  let obtido = 0, maximo = 0, eliminatoria = false;
  for (const p of perguntas) {
    if (p.tipo === "TEXTO" || !p.opcoes.length) continue;
    const escolhidas = ([] as string[]).concat(respostas[p.id] ?? []);
    const max = p.tipo === "MULTIPLA"
      ? p.opcoes.reduce((s, o) => s + Math.max(0, o.pontos), 0)
      : Math.max(0, ...p.opcoes.map((o) => o.pontos));
    maximo += max * p.peso;
    for (const o of p.opcoes) {
      if (!escolhidas.includes(o.id)) continue;
      obtido += o.pontos * p.peso;
      if (o.elimina) eliminatoria = true;
    }
  }
  return { nota: maximo > 0 ? Math.round(Math.max(0, obtido) / maximo * 1000) / 10 : null, eliminatoria };
}

function faltando(perguntas: Pergunta[], respostas: Record<string, string | string[]>) {
  return perguntas.filter((p) => p.obrigatoria && ([] as string[]).concat(respostas[p.id] ?? []).every((v) => !String(v).trim()));
}

// ───────────────────────── área do candidato (só a própria candidatura)

function donoOuErro(ator: Pick<Ator, "pessoaId" | "perfil">, c: { pessoaId: string } | undefined | null) {
  if (!c || ator.perfil !== "CANDIDATO" || !ator.pessoaId || c.pessoaId !== ator.pessoaId) throw new Error("Candidatura não encontrada.");
}

export async function candidaturasDoCandidato(ator: Pick<Ator, "pessoaId" | "perfil">) {
  if (ator.perfil !== "CANDIDATO" || !ator.pessoaId) return [];
  return db.query.candidaturas.findMany({
    where: eq(schema.candidaturas.pessoaId, ator.pessoaId),
    with: { funcao: true, versao: true, eventos: { orderBy: (e, { asc }) => asc(e.em) } },
    orderBy: desc(schema.candidaturas.criadoEm),
  });
}

/** Leitura usada pela API e pela tela do candidato: só devolve se a candidatura for dele. */
export async function candidaturaDoCandidato(ator: Pick<Ator, "pessoaId" | "perfil">, id: string) {
  const c = await db.query.candidaturas.findFirst({ where: eq(schema.candidaturas.id, id), with: { funcao: true, versao: true, eventos: true } });
  donoOuErro(ator, c);
  return c!;
}

export type DadosCandidatura = { funcaoId?: string | null; cidade?: string; uf?: string; experiencia?: string; disponibilidade?: string; qualificacoes?: string };

export async function salvarCandidatura(ator: Ator, id: string, dados: DadosCandidatura, respostas: Record<string, string | string[]>, enviar: boolean) {
  const c = await db.query.candidaturas.findFirst({ where: eq(schema.candidaturas.id, id) });
  donoOuErro(ator, c);
  if (c!.status !== "RASCUNHO") throw new Error("A candidatura já foi enviada e não pode mais ser alterada.");
  const funcaoId = dados.funcaoId || null;
  // a versão do questionário é a publicada no momento em que a função é escolhida; trocar a função troca o questionário
  let versaoId = c!.questionarioVersaoId;
  let resp = respostas;
  if (funcaoId !== c!.funcaoId || !versaoId) {
    versaoId = (await versaoPublicadaDaFuncao(funcaoId))?.id ?? null;
    if (funcaoId !== c!.funcaoId) resp = {};
  }
  const versao = versaoId ? await db.query.questionarioVersoes.findFirst({ where: eq(schema.questionarioVersoes.id, versaoId) }) : null;
  const ids = new Set((versao?.perguntas ?? []).map((p) => p.id));
  const limpas = Object.fromEntries(Object.entries(resp).filter(([k]) => ids.has(k)));
  const { nota, eliminatoria } = calcularNota(versao?.perguntas ?? [], limpas);
  const base = {
    funcaoId, cidade: dados.cidade?.trim() || null, uf: dados.uf?.trim().toUpperCase().slice(0, 2) || null,
    experiencia: dados.experiencia?.trim() || null, disponibilidade: dados.disponibilidade?.trim() || null,
    qualificacoes: dados.qualificacoes?.trim() || null, questionarioVersaoId: versaoId, respostas: limpas, nota, eliminatoria,
    atualizadoEm: new Date(),
  };
  if (enviar) {
    const erros: string[] = [];
    if (!funcaoId) erros.push("escolha a função");
    if (!base.cidade || !base.uf) erros.push("informe cidade e UF");
    if (!base.experiencia) erros.push("conte sua experiência");
    if (!base.disponibilidade) erros.push("informe sua disponibilidade");
    const sem = faltando(versao?.perguntas ?? [], limpas);
    if (sem.length) erros.push(`responda ${sem.length === 1 ? "à pergunta obrigatória" : `às ${sem.length} perguntas obrigatórias`} do questionário`);
    if (erros.length) {
      await db.update(schema.candidaturas).set(base).where(eq(schema.candidaturas.id, id));
      throw new Error(`Rascunho salvo, mas falta: ${erros.join("; ")}.`);
    }
  }
  await db.update(schema.candidaturas).set({ ...base, ...(enviar ? { status: "ENVIADA" as const, enviadaEm: new Date() } : {}) })
    .where(eq(schema.candidaturas.id, id));
  if (enviar) {
    await db.insert(schema.candidaturaEventos).values({ candidaturaId: id, de: "RASCUNHO", para: "ENVIADA", porNome: ator.nome, porUsuarioId: ator.id, motivo: "Enviada pelo candidato" });
    await auditar(ator, "candidatura.enviada", "candidatura", id, { versaoQuestionario: versao?.numero ?? null });
  }
  return { nota, eliminatoria, enviada: enviar };
}

export async function desistir(ator: Ator, id: string) {
  const c = await db.query.candidaturas.findFirst({ where: eq(schema.candidaturas.id, id) });
  donoOuErro(ator, c);
  if (!(ATIVAS as readonly string[]).includes(c!.status)) throw new Error("Esta candidatura já foi encerrada.");
  await db.update(schema.candidaturas).set({ status: "DESISTENTE", atualizadoEm: new Date() }).where(eq(schema.candidaturas.id, id));
  await db.insert(schema.candidaturaEventos).values({ candidaturaId: id, de: c!.status, para: "DESISTENTE", porNome: ator.nome, porUsuarioId: ator.id, motivo: "Desistência informada pelo candidato" });
  await auditar(ator, "candidatura.desistencia", "candidatura", id);
}

/** Nova candidatura (outra função ou depois de encerrada a anterior). Só uma ativa por vez. */
export async function novaCandidatura(ator: Ator) {
  if (ator.perfil !== "CANDIDATO" || !ator.pessoaId) throw new Error("Acesso de candidato necessário.");
  const ativa = await db.query.candidaturas.findFirst({
    where: and(eq(schema.candidaturas.pessoaId, ator.pessoaId), inArray(schema.candidaturas.status, [...ATIVAS])),
  });
  if (ativa) throw new Error("Você já tem uma candidatura em andamento.");
  const [c] = await db.insert(schema.candidaturas).values({ pessoaId: ator.pessoaId, avisoPrivacidadeVersao: VERSAO_AVISO_CANDIDATOS, avisoAceitoEm: new Date() }).returning();
  await db.insert(schema.candidaturaEventos).values({ candidaturaId: c.id, para: "RASCUNHO", porNome: ator.nome, porUsuarioId: ator.id, motivo: "Nova candidatura" });
  return c;
}

// ───────────────────────── painel de seleção (RH)

export type FiltrosSelecao = { funcao?: string; cidade?: string; situacao?: string; notaMin?: string; busca?: string };

export async function listarCandidaturas(ator: Ator, f: FiltrosSelecao = {}) {
  exigir(ator, "selecao.ver");
  const cond = [ne(schema.candidaturas.status, "RASCUNHO"), isNotNull(schema.candidaturas.enviadaEm)];
  if (f.funcao) cond.push(eq(schema.candidaturas.funcaoId, f.funcao));
  if (f.situacao) cond.push(eq(schema.candidaturas.status, f.situacao as "ENVIADA"));
  const lista = await db.query.candidaturas.findMany({
    where: and(...cond), with: { pessoa: true, funcao: true, versao: true }, orderBy: desc(schema.candidaturas.enviadaEm),
  });
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
  return lista
    .filter((c) => !f.cidade || norm(c.cidade ?? "").includes(norm(f.cidade)))
    .filter((c) => !f.busca || norm(c.pessoa.nome).includes(norm(f.busca)))
    .filter((c) => !f.notaMin || (c.nota ?? -1) >= Number(f.notaMin));
}

export async function fichaCandidatura(ator: Ator, id: string) {
  exigir(ator, "selecao.ver");
  const c = await db.query.candidaturas.findFirst({
    where: eq(schema.candidaturas.id, id),
    with: { pessoa: true, funcao: true, versao: { with: { questionario: true } }, eventos: { orderBy: (e, { asc }) => asc(e.em) } },
  });
  if (!c || c.status === "RASCUNHO") throw new Error("Candidatura não encontrada.");
  await auditar(ator, "candidatura.visualizada", "candidatura", id);
  return c;
}

export async function decidirCandidatura(ator: Ator, id: string, para: string, motivo: string) {
  exigir(ator, "selecao.decidir");
  const c = await db.query.candidaturas.findFirst({ where: eq(schema.candidaturas.id, id) });
  if (!c) throw new Error("Candidatura não encontrada.");
  if (!transicoesRh(c.status).includes(para)) throw new Error(`Não é possível passar de "${SITUACAO[c.status].rotulo}" para "${SITUACAO[para]?.rotulo ?? para}".`);
  if (["APROVADA", "REPROVADA", "BANCO_TALENTOS"].includes(para) && motivo.trim().length < 5) throw new Error("Registre o motivo da decisão.");
  await db.update(schema.candidaturas).set({ status: para as "APROVADA", atualizadoEm: new Date() }).where(eq(schema.candidaturas.id, id));
  await db.insert(schema.candidaturaEventos).values({ candidaturaId: id, de: c.status, para, porNome: ator.nome, porUsuarioId: ator.id, motivo: motivo.trim() || null });
  await auditar(ator, "candidatura.decisao", "candidatura", id, { de: c.status, para, motivo });
}

// ───────────────────────── questionários (RH)

export async function listarQuestionarios(ator: Ator) {
  exigir(ator, "selecao.ver");
  return db.query.questionarios.findMany({
    with: { funcao: true, versoes: { orderBy: (v, { desc }) => desc(v.numero) } },
    orderBy: (q, { asc }) => asc(q.titulo),
  });
}

export async function criarQuestionario(ator: Ator, d: { titulo: string; funcaoId: string | null }) {
  exigir(ator, "questionario.editar");
  if (!d.titulo.trim()) throw new Error("Informe o título.");
  const [q] = await db.insert(schema.questionarios).values({ titulo: d.titulo.trim(), funcaoId: d.funcaoId || null }).returning();
  const [v] = await db.insert(schema.questionarioVersoes).values({ questionarioId: q.id, numero: 1, perguntas: [] }).returning();
  await auditar(ator, "questionario.criado", "questionario", q.id, { titulo: q.titulo });
  return v;
}

const esquemaPergunta = z.object({
  id: z.string().min(1), texto: z.string().trim().min(3, "Toda pergunta precisa de texto."),
  tipo: z.enum(["UNICA", "MULTIPLA", "SIM_NAO", "TEXTO"]), obrigatoria: z.boolean(), peso: z.number().min(0).max(10),
  opcoes: z.array(z.object({ id: z.string().min(1), texto: z.string().trim().min(1, "Toda opção precisa de texto."), pontos: z.number().min(-10).max(10), elimina: z.boolean() })),
}).refine((p) => p.tipo === "TEXTO" || p.opcoes.length >= 2, { message: "Perguntas de escolha precisam de pelo menos 2 opções." });

export async function salvarRascunhoQuestionario(ator: Ator, versaoId: string, d: { instrucoes: string; perguntas: Pergunta[] }) {
  exigir(ator, "questionario.editar");
  const v = await db.query.questionarioVersoes.findFirst({ where: eq(schema.questionarioVersoes.id, versaoId) });
  if (!v) throw new Error("Versão não encontrada.");
  if (v.status !== "RASCUNHO") throw new Error("Versão publicada não muda. Crie uma nova versão.");
  const perguntas = z.array(esquemaPergunta).parse(d.perguntas);
  await db.update(schema.questionarioVersoes).set({ perguntas, instrucoes: d.instrucoes.trim() || null }).where(eq(schema.questionarioVersoes.id, versaoId));
}

export async function publicarVersao(ator: Ator, versaoId: string) {
  exigir(ator, "questionario.editar");
  const v = await db.query.questionarioVersoes.findFirst({ where: eq(schema.questionarioVersoes.id, versaoId) });
  if (!v || v.status !== "RASCUNHO") throw new Error("Só um rascunho pode ser publicado.");
  if (!v.perguntas.length) throw new Error("Inclua ao menos uma pergunta antes de publicar.");
  await db.update(schema.questionarioVersoes).set({ status: "ARQUIVADA" })
    .where(and(eq(schema.questionarioVersoes.questionarioId, v.questionarioId), eq(schema.questionarioVersoes.status, "PUBLICADA")));
  await db.update(schema.questionarioVersoes).set({ status: "PUBLICADA", publicadaEm: new Date(), publicadaPorNome: ator.nome }).where(eq(schema.questionarioVersoes.id, versaoId));
  await auditar(ator, "questionario.publicado", "questionario", v.questionarioId, { versao: v.numero });
}

/** Nova versão a partir da mais recente. Candidaturas já respondidas continuam ligadas à versão que responderam. */
export async function novaVersao(ator: Ator, questionarioId: string) {
  exigir(ator, "questionario.editar");
  const vs = await db.query.questionarioVersoes.findMany({ where: eq(schema.questionarioVersoes.questionarioId, questionarioId), orderBy: desc(schema.questionarioVersoes.numero) });
  const rascunho = vs.find((v) => v.status === "RASCUNHO");
  if (rascunho) return rascunho;
  const base = vs[0];
  const [v] = await db.insert(schema.questionarioVersoes).values({
    questionarioId, numero: (base?.numero ?? 0) + 1, perguntas: base?.perguntas ?? [], instrucoes: base?.instrucoes ?? null,
  }).returning();
  await auditar(ator, "questionario.nova_versao", "questionario", questionarioId, { versao: v.numero });
  return v;
}

export async function versaoQuestionario(ator: Ator, versaoId: string) {
  exigir(ator, "selecao.ver");
  return db.query.questionarioVersoes.findFirst({ where: eq(schema.questionarioVersoes.id, versaoId), with: { questionario: { with: { funcao: true } } } });
}
