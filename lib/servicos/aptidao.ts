// Aptidão por atividade e quadro "pronto para auditoria" por obra (Etapa 4).
// Atividade = autorização exigida pelo curso (ex.: Trabalho em altura) ou o que o curso libera (ex.: trabalho a quente);
// os demais cursos obrigatórios formam "Acesso à obra". Cada requisito: atende / pendente / vencido.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { aptoParaFuncao } from "./admissoes";
import { matrizEfetiva } from "./cadastro";
import { certificadosDoColaborador } from "./certificacao";

export type Situacao = "ATENDE" | "PENDENTE" | "VENCIDO";
type Mat = typeof schema.matriculas.$inferSelect;

export function situacaoMatricula(m: Mat | undefined, hoje = new Date()): Situacao {
  if (!m || m.status === "CANCELADA") return "PENDENTE";
  if (m.status === "VENCIDO" || (m.status === "CAPACITADO" && m.validoAte && m.validoAte < hoje)) return "VENCIDO";
  return m.status === "CAPACITADO" ? "ATENDE" : "PENDENTE";
}
const pior = (l: Situacao[]): Situacao => (l.includes("VENCIDO") ? "VENCIDO" : l.includes("PENDENTE") ? "PENDENTE" : "ATENDE");

/** Matrícula que vale para cada curso: a capacitação ainda válida (durante a renovação) ou, se não houver, a mais recente. */
function porCurso(mats: Mat[], hoje = new Date()) {
  const m = new Map<string, Mat>();
  const valida = (x: Mat) => x.status === "CAPACITADO" && (!x.validoAte || x.validoAte >= hoje);
  for (const x of mats.filter((y) => y.status !== "CANCELADA")) {
    const a = m.get(x.cursoId);
    if (!a || (valida(x) && !valida(a)) || (valida(x) === valida(a) && x.matriculadoEm > a.matriculadoEm)) m.set(x.cursoId, x);
  }
  return m;
}

export async function aptidaoPorAtividade(colaboradorId: string, hoje = new Date()) {
  const c = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, colaboradorId), with: { matriculas: true, autorizacoes: true } });
  if (!c) throw new Error("Funcionário não encontrado.");
  const matriz = (await matrizEfetiva(c.funcaoId, c.obraId)).filter((l) => l.classificacao === "OBRIGATORIO" || l.classificacao === "INTERNO" || c.matriculas.some((m) => m.cursoId === l.cursoId && m.status !== "CANCELADA"));
  const mats = porCurso(c.matriculas);
  const aso = await aptoParaFuncao(colaboradorId);
  const grupos = new Map<string, { atividade: string; itens: { requisito: string; situacao: Situacao }[] }>();
  const add = (atividade: string, requisito: string, situacao: Situacao) => {
    const g = grupos.get(atividade) ?? { atividade, itens: [] };
    if (!g.itens.some((i) => i.requisito === requisito)) g.itens.push({ requisito, situacao });
    grupos.set(atividade, g);
  };
  for (const l of matriz.filter((x) => x.classificacao !== "RECOMENDADO")) {
    const atividade = l.curso.exigeAutorizacao ?? l.curso.atividadesLibera ?? "Acesso à obra";
    add(atividade, `${l.curso.codigo} — ${l.curso.titulo}`, situacaoMatricula(mats.get(l.cursoId), hoje));
    if (l.curso.exigeAutorizacao) {
      const aut = c.autorizacoes.find((a) => a.atividade === l.curso.exigeAutorizacao && !a.revogadaEm);
      add(atividade, `Autorização: ${l.curso.exigeAutorizacao}`, !aut ? "PENDENTE" : aut.validoAte && aut.validoAte < hoje ? "VENCIDO" : "ATENDE");
    }
  }
  for (const g of grupos.values()) add(g.atividade, "ASO: apto para a função", aso === null ? "PENDENTE" : aso ? "ATENDE" : "VENCIDO");
  return [...grupos.values()].map((g) => ({ ...g, situacao: pior(g.itens.map((i) => i.situacao)), faltam: g.itens.filter((i) => i.situacao !== "ATENDE") }))
    .sort((a, b) => (a.atividade === "Acesso à obra" ? -1 : b.atividade === "Acesso à obra" ? 1 : a.atividade.localeCompare(b.atividade)));
}

/** Quadro da obra: funcionários com alocação vigente × requisitos da matriz (obrigatórios e internos). */
export async function quadroAuditoriaObra(obraId: string, hoje = new Date()) {
  const obra = await db.query.obras.findFirst({ where: eq(schema.obras.id, obraId) });
  if (!obra) throw new Error("Obra não encontrada.");
  const alocs = await db.query.alocacoes.findMany({ where: and(eq(schema.alocacoes.obraId, obraId), isNull(schema.alocacoes.fim)) });
  const ids = [...new Set(alocs.map((a) => a.colaboradorId))];
  const colabs = ids.length ? await db.query.colaboradores.findMany({ where: inArray(schema.colaboradores.id, ids), with: { funcao: true, matriculas: true }, orderBy: (c, { asc }) => asc(c.nome) }) : [];
  const ativos = colabs.filter((c) => !c.desligadoEm);
  const exigidos = new Map<string, { id: string; codigo: string; titulo: string }>();
  const porColab = new Map<string, Set<string>>();
  for (const c of ativos) {
    const m = (await matrizEfetiva(c.funcaoId, obraId)).filter((l) => l.classificacao === "OBRIGATORIO" || l.classificacao === "INTERNO");
    porColab.set(c.id, new Set(m.map((l) => l.cursoId)));
    for (const l of m) exigidos.set(l.cursoId, { id: l.cursoId, codigo: l.curso.codigo, titulo: l.curso.titulo });
  }
  const cursos = [...exigidos.values()].sort((a, b) => a.codigo.localeCompare(b.codigo));
  const linhas = await Promise.all(ativos.map(async (c) => {
    const mats = porCurso(c.matriculas);
    const certs = (await certificadosDoColaborador(c.id)).filter((x) => x.status === "VALIDO" && x.tipo === "INTEGRAL");
    const aso = await aptoParaFuncao(c.id);
    const celulas = cursos.map((k) => {
      if (!porColab.get(c.id)!.has(k.id)) return { cursoId: k.id, situacao: null as Situacao | null, cert: null as null | { numero: string; codigo: string; id: string }, validoAte: null as Date | null };
      const m = mats.get(k.id);
      const cert = m ? certs.find((x) => x.matriculaId === m.id) : undefined;
      return { cursoId: k.id, situacao: situacaoMatricula(m, hoje), cert: cert ? { numero: cert.numero, codigo: cert.codigoVerificacao, id: cert.id } : null, validoAte: m?.validoAte ?? null };
    });
    const sits = celulas.map((x) => x.situacao).filter(Boolean) as Situacao[];
    return { colaborador: c, aso, celulas, situacao: pior([...sits, aso === null ? "PENDENTE" : aso ? "ATENDE" : "VENCIDO"]) };
  }));
  return { obra, cursos, linhas, geradoEm: hoje };
}

export const ROTULO_SITUACAO: Record<Situacao, string> = { ATENDE: "Atende", PENDENTE: "Pendente", VENCIDO: "Vencido" };
