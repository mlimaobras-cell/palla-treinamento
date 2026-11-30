import { and, eq, isNull, or } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db, schema } from "@/db";
import { auditar } from "@/lib/auditoria";
import { cifrarCpf, cpfValido, hashCpf, somenteDigitos, tokenConvite } from "@/lib/cripto";
import { exigir, type Ator } from "@/lib/permissoes";

export const VERSAO_AVISO_PRIVACIDADE = "2026-10";

/**
 * Matriz efetiva em 3 níveis. Precedência (o mais específico vale): todos os funcionários → função →
 * obra (todas as funções) → obra + função. `nivel` diz de onde veio cada curso.
 */
export async function matrizEfetiva(funcaoId: string, obraId: string | null) {
  const linhas = await db.query.matrizFuncao.findMany({
    where: and(
      or(isNull(schema.matrizFuncao.funcaoId), eq(schema.matrizFuncao.funcaoId, funcaoId)),
      obraId ? or(isNull(schema.matrizFuncao.obraId), eq(schema.matrizFuncao.obraId, obraId)) : isNull(schema.matrizFuncao.obraId),
    ),
    with: { curso: true },
  });
  type Nivel = "TODOS" | "FUNCAO" | "OBRA" | "OBRA_FUNCAO";
  const nivelDe = (l: (typeof linhas)[number]): Nivel => (l.obraId ? (l.funcaoId ? "OBRA_FUNCAO" : "OBRA") : l.funcaoId ? "FUNCAO" : "TODOS");
  const ordem: Nivel[] = ["TODOS", "FUNCAO", "OBRA", "OBRA_FUNCAO"];
  const porCurso = new Map<string, (typeof linhas)[number] & { nivel: Nivel }>();
  for (const n of ordem) for (const l of linhas.filter((x) => nivelDe(x) === n)) porCurso.set(l.cursoId, { ...l, nivel: n });
  return [...porCurso.values()]
    .filter((l) => l.curso.ativo)
    .sort((a, b) => a.curso.ordem - b.curso.ordem);
}

/**
 * Matrícula automática pela matriz. Obrigatórios, internos e recomendados são matriculados;
 * condicionais só entram quando a Segurança do Trabalho confirma que a atividade existe.
 */
export async function matricularPelaMatriz(colaboradorId: string, ator: Pick<Ator, "id" | "nome"> | null) {
  const colab = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, colaboradorId) });
  if (!colab) throw new Error("Colaborador não encontrado.");
  const matriz = await matrizEfetiva(colab.funcaoId, colab.obraId);
  const existentes = await db.query.matriculas.findMany({ where: eq(schema.matriculas.colaboradorId, colaboradorId) });
  const ativos = new Set(existentes.filter((m) => m.status !== "CANCELADA").map((m) => m.cursoId));
  const novas = matriz.filter((l) => l.classificacao !== "CONDICIONAL" && !ativos.has(l.cursoId));
  if (novas.length) {
    await db.insert(schema.matriculas).values(
      novas.map((l) => ({ colaboradorId, cursoId: l.cursoId, classificacao: l.classificacao })),
    );
    await auditar(ator, "matricula.automatica", "colaborador", colaboradorId, {
      cursos: novas.map((l) => l.curso.codigo),
    });
  }
  return novas.length;
}

export async function matricularCondicional(ator: Ator, colaboradorId: string, cursoId: string, justificativa: string) {
  exigir(ator, "matriz.editar");
  if (!justificativa.trim()) throw new Error("Informe a atividade que torna o curso aplicável.");
  const [m] = await db.insert(schema.matriculas).values({
    colaboradorId, cursoId, classificacao: "CONDICIONAL", observacao: justificativa,
  }).returning();
  await auditar(ator, "matricula.condicional", "matricula", m.id, { justificativa });
  return m;
}

/**
 * Inclui um curso que não está na matriz da função (ex.: o mini curso para um engenheiro acompanhar).
 * Entra como RECOMENDADO: aparece para o colaborador e fica registrado, mas não conta para a liberação de acesso.
 */
export async function matricularAvulso(ator: Ator, colaboradorId: string, cursoId: string, motivo: string) {
  exigir(ator, "matriz.editar");
  if (!motivo.trim()) throw new Error("Informe o motivo da inclusão.");
  const ja = await db.query.matriculas.findFirst({ where: (m, { and, eq, ne }) => and(eq(m.colaboradorId, colaboradorId), eq(m.cursoId, cursoId), ne(m.status, "CANCELADA")) });
  if (ja) throw new Error("O colaborador já está matriculado neste curso.");
  const [m] = await db.insert(schema.matriculas).values({ colaboradorId, cursoId, classificacao: "RECOMENDADO", observacao: `Incluído pela equipe: ${motivo}` }).returning();
  await auditar(ator, "matricula.avulsa", "matricula", m.id, { motivo });
  return m;
}

export async function criarConvite(
  ator: Ator,
  dados: { obraId: string; funcaoId: string; empresaId: string; nomeSugerido?: string; validadeDias?: number },
) {
  exigir(ator, "convite.criar");
  const [c] = await db.insert(schema.convites).values({
    token: tokenConvite(),
    obraId: dados.obraId,
    funcaoId: dados.funcaoId,
    empresaId: dados.empresaId,
    nomeSugerido: dados.nomeSugerido || null,
    expiraEm: new Date(Date.now() + (dados.validadeDias ?? 15) * 86400_000),
    criadoPorId: ator.id,
  }).returning();
  await auditar(ator, "convite.criar", "convite", c.id, { obraId: dados.obraId, funcaoId: dados.funcaoId });
  return c;
}

export async function buscarConviteValido(token: string) {
  const c = await db.query.convites.findFirst({
    where: eq(schema.convites.token, token),
    with: { obra: true, funcao: true, empresa: true },
  });
  if (!c) return { erro: "Convite não encontrado." } as const;
  if (c.usadoEm) return { erro: "Este convite já foi utilizado. Faça login com seu e-mail e senha." } as const;
  if (c.expiraEm < new Date()) return { erro: "Este convite expirou. Peça um novo link ao RH." } as const;
  return { convite: c } as const;
}

export const esquemaCadastro = z.object({
  nome: z.string().trim().min(5, "Informe o nome completo."),
  cpf: z.string().refine(cpfValido, "CPF inválido."),
  dataNascimento: z.string().trim().optional()
    .transform((s, ctx) => {
      if (!s) return undefined;
      const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) ?? s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (!m) { ctx.addIssue({ code: "custom", message: "Data de nascimento: use o formato dd/mm/aaaa." }); return z.NEVER; }
      const [dia, mes, ano] = s.includes("/") ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]];
      const d = new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia), 12));
      const idade = (Date.now() - d.getTime()) / (365.25 * 86400_000);
      if (d.getUTCDate() !== Number(dia) || d.getUTCMonth() !== Number(mes) - 1 || idade < 14 || idade > 100) {
        ctx.addIssue({ code: "custom", message: "Data de nascimento inválida." }); return z.NEVER;
      }
      return d;
    }),
  telefone: z.string().trim().min(10, "Informe o telefone com DDD."),
  email: z.string().trim().toLowerCase().optional().transform((v) => v || undefined)
    .refine((v) => !v || z.string().email().safeParse(v).success, "E-mail inválido."),
  senha: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres."),
  consentimento: z.literal(true, { message: "É preciso confirmar a leitura do aviso de privacidade." }),
  ficticio: z.boolean().optional(),
});

export async function cadastrarPorConvite(token: string, entrada: z.input<typeof esquemaCadastro>) {
  const r = await buscarConviteValido(token);
  if ("erro" in r) throw new Error(r.erro);
  const d = esquemaCadastro.parse(entrada);
  const cpfH = hashCpf(d.cpf);
  const jaExiste = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.cpfHash, cpfH) });
  if (jaExiste) throw new Error("Você já tem cadastro com este CPF. Use \"Entrar\" no topo da página. Se esqueceu a senha, peça ao RH um link de nova senha.");
  const emailEmUso = d.email ? await db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, d.email) }) : undefined;
  if (emailEmUso) throw new Error("Este e-mail já tem cadastro. Use \"Entrar\" no topo da página. Se esqueceu a senha, peça ao RH um link de nova senha.");

  const resultado = await db.transaction(async (tx) => {
    // pessoa única por CPF: reaproveita a do candidato, se já existir
    const pessoa = (await tx.query.pessoas.findFirst({ where: eq(schema.pessoas.cpfHash, cpfH) }))
      ?? (await tx.insert(schema.pessoas).values({
        nome: d.nome, cpfCifrado: cifrarCpf(d.cpf), cpfHash: cpfH, cpfFinal: somenteDigitos(d.cpf).slice(-2),
        telefone: d.telefone, email: d.email ?? null, dataNascimento: d.dataNascimento ?? null,
      }).returning())[0];
    const [colab] = await tx.insert(schema.colaboradores).values({
      pessoaId: pessoa.id,
      nome: d.nome,
      cpfCifrado: cifrarCpf(d.cpf),
      cpfHash: cpfH,
      cpfFinal: somenteDigitos(d.cpf).slice(-2),
      dataNascimento: d.dataNascimento ?? null,
      telefone: d.telefone,
      email: d.email ?? null,
      empresaId: r.convite.empresaId,
      funcaoId: r.convite.funcaoId,
      obraId: r.convite.obraId,
      consentimentoLgpdEm: new Date(),
      versaoAvisoPrivacidade: VERSAO_AVISO_PRIVACIDADE,
      dadoFicticio: !!d.ficticio,
    }).returning();
    const [usuario] = await tx.insert(schema.usuarios).values({
      nome: d.nome,
      email: d.email ?? null,
      senhaHash: await bcrypt.hash(d.senha, 10),
      perfil: "COLABORADOR",
      colaboradorId: colab.id,
      pessoaId: pessoa.id,
    }).returning();
    await tx.insert(schema.alocacoes).values({
      colaboradorId: colab.id, obraId: r.convite.obraId, funcaoId: r.convite.funcaoId, inicio: new Date(), motivo: "Cadastro pelo link de admissão",
    });
    await tx.update(schema.convites).set({ usadoEm: new Date() }).where(eq(schema.convites.id, r.convite.id));
    return { colab, usuario };
  });
  await auditar({ id: resultado.usuario.id, nome: d.nome }, "colaborador.cadastro_por_convite", "colaborador", resultado.colab.id, {
    conviteId: r.convite.id, obra: r.convite.obra.codigo, funcao: r.convite.funcao.codigo,
    aviso: VERSAO_AVISO_PRIVACIDADE,
  });
  await matricularPelaMatriz(resultado.colab.id, { id: resultado.usuario.id, nome: d.nome });
  return resultado;
}

export async function alterarFuncaoObra(ator: Ator, colaboradorId: string, funcaoId: string, obraId: string | null) {
  exigir(ator, "colaborador.cadastrar");
  const antes = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, colaboradorId) });
  if (!antes) throw new Error("Colaborador não encontrado.");
  await db.update(schema.colaboradores).set({ funcaoId, obraId }).where(eq(schema.colaboradores.id, colaboradorId));
  if (antes.obraId !== obraId || antes.funcaoId !== funcaoId) await registrarAlocacao(ator, colaboradorId, obraId, funcaoId, "Mudança de função ou obra");
  await auditar(ator, "colaborador.alterar_funcao_obra", "colaborador", colaboradorId, { funcaoId, obraId });
  return matricularPelaMatriz(colaboradorId, ator);
}

/** Encerra a alocação vigente e abre a nova (o histórico de transferências fica preservado). */
export async function registrarAlocacao(ator: Pick<Ator, "id"> | null, colaboradorId: string, obraId: string | null, funcaoId: string, motivo: string, extras?: { equipeId?: string | null; liderId?: string | null }) {
  const agora = new Date();
  await db.update(schema.alocacoes).set({ fim: agora })
    .where(and(eq(schema.alocacoes.colaboradorId, colaboradorId), isNull(schema.alocacoes.fim)));
  if (!obraId) return null;
  const [a] = await db.insert(schema.alocacoes).values({
    colaboradorId, obraId, funcaoId, inicio: agora, motivo, criadoPorId: ator?.id ?? null,
    equipeId: extras?.equipeId ?? null, liderId: extras?.liderId ?? null,
  }).returning();
  return a;
}
