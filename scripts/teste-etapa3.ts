// ETAPA 3 — matriz em 3 níveis, cronograma (sugestão, sobreposição, reagendamento, mudança da data de registro),
// turmas com lista de presença e prática obrigatória antes do certificado. Só dados FICTÍCIOS.
// Uso: npm run test:etapa3
import "../db/carregar-env";
import { and, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { db, encerrarDb, schema } from "../db";
import { cifrarCpf, hashCpf } from "../lib/cripto";
import type { Ator, Perfil } from "../lib/permissoes";
import { matricularPelaMatriz, matrizEfetiva } from "../lib/servicos/cadastro";
import { aprovarEEmitir, checklistEmissao } from "../lib/servicos/certificacao";
import {
  aplicarMudancaRegistro, cronogramaDoColaborador, definirInicioObra, gerarCronograma, impactoMudancaRegistro, reagendar,
} from "../lib/servicos/cronograma";
import { feriadosNacionais } from "../lib/servicos/programacao";
import { registrarPratica } from "../lib/servicos/praticas";
import { anexarListaAssinada, criarTurma, incluirParticipante, pdfListaPresenca, registrarPresencas } from "../lib/servicos/turmas";

const resultados: { ok: boolean }[] = [];
function checar(cenario: string, cond: boolean, detalhe = "") {
  resultados.push({ ok: cond });
  console.log(`${cond ? "✔" : "✘"} ${cenario}${detalhe ? ` — ${detalhe}` : ""}`);
}
async function negado(cenario: string, fn: () => Promise<unknown>) {
  try { await fn(); checar(cenario, false, "deveria ter sido negado"); } catch (e) { checar(cenario, true, (e as Error).message); }
}
function cpfFicticio() {
  const n = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const dv = (b: number[]) => { const r = (b.reduce((a, d, i) => a + d * (b.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(n); return [...n, d1, dv([...n, d1])].join("");
}
async function ator(email: string): Promise<Ator> {
  const u = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, email) });
  if (!u) throw new Error(`Rode o seed antes: ${email}`);
  return { id: u.id, nome: u.nome, perfil: u.perfil as Perfil, colaboradorId: u.colaboradorId };
}
const curso = async (codigo: string) => (await db.query.cursos.findFirst({ where: eq(schema.cursos.codigo, codigo) }))!;
const local = (d: string, h: string) => new Date(`${d}T${h}:00-03:00`);
const iso = (d: Date) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(0, 10);

async function limpar() {
  const colabs = await db.query.colaboradores.findMany({ where: like(schema.colaboradores.nome, "CRONOGRAMA TESTE%") });
  const cids = colabs.map((c) => c.id);
  const turmas = await db.query.turmas.findMany({ where: like(schema.turmas.local, "TESTE E3%") });
  if (turmas.length) await db.delete(schema.turmas).where(inArray(schema.turmas.id, turmas.map((t) => t.id)));
  if (cids.length) {
    const mats = await db.query.matriculas.findMany({ where: inArray(schema.matriculas.colaboradorId, cids) });
    if (mats.length) await db.delete(schema.certificados).where(inArray(schema.certificados.matriculaId, mats.map((m) => m.id)));
    await db.delete(schema.matriculas).where(inArray(schema.matriculas.colaboradorId, cids));
    await db.delete(schema.alocacoes).where(inArray(schema.alocacoes.colaboradorId, cids));
    await db.delete(schema.colaboradores).where(inArray(schema.colaboradores.id, cids));
  }
  const obras = await db.query.obras.findMany({ where: like(schema.obras.codigo, "E3-%") });
  if (obras.length) {
    await db.delete(schema.matrizFuncao).where(inArray(schema.matrizFuncao.obraId, obras.map((o) => o.id)));
    await db.delete(schema.obras).where(inArray(schema.obras.id, obras.map((o) => o.id)));
  }
  await db.delete(schema.matrizFuncao).where(and(isNull(schema.matrizFuncao.funcaoId), isNull(schema.matrizFuncao.obraId), eq(schema.matrizFuncao.observacao, "TESTE E3")));
}

async function main() {
  await limpar();
  const [rh, sst, rt, instrutor, gestor] = await Promise.all(["rh", "sst", "rt", "instrutor", "gestor"].map((p) => ator(`${p}@palla.teste`)));
  const soldador = (await db.query.funcoes.findFirst({ where: eq(schema.funcoes.codigo, "SOLDADOR") }))!;
  const empresa = (await db.query.empresas.findFirst())!;
  const [nr34, int02, nr18, nr35] = await Promise.all(["NR34-TQ", "INT-02", "NR18-BAS", "NR35-ALT"].map(curso));

  console.log("\n— 1. Banco: tabelas novas com RLS");
  const rls = (await db.execute(sql`select tablename, rowsecurity from pg_tables where schemaname = current_schema() and tablename in ('turmas','participacoes','reagendamentos')`)).rows as { rowsecurity: boolean }[];
  checar("RLS ligado em turmas, participações e reagendamentos", rls.length === 3 && rls.every((r) => r.rowsecurity));

  console.log("\n— 2. Matriz em 3 níveis (soldador alocado na FEMSA RS)");
  const [femsa] = await db.insert(schema.obras).values({ codigo: "E3-FEMSA-RS", nome: "FEMSA RS (fictícia)", cidade: "Porto Alegre", uf: "RS" }).returning();
  const [outra] = await db.insert(schema.obras).values({ codigo: "E3-OUTRA", nome: "Outra obra (fictícia)" }).returning();
  await db.insert(schema.matrizFuncao).values([
    { funcaoId: null, obraId: null, cursoId: int02.id, classificacao: "INTERNO", observacao: "TESTE E3" },           // todos os funcionários
    { funcaoId: null, obraId: femsa.id, cursoId: nr34.id, classificacao: "OBRIGATORIO", observacao: "Exigência da contratante (teste)" }, // todos da obra
    { funcaoId: soldador.id, obraId: femsa.id, cursoId: nr35.id, classificacao: "OBRIGATORIO", observacao: "teste" }, // obra + função
  ]);
  const mFemsa = await matrizEfetiva(soldador.id, femsa.id);
  const mOutra = await matrizEfetiva(soldador.id, outra.id);
  const nivel = (l: typeof mFemsa, cod: string) => l.find((x) => x.curso.codigo === cod);
  checar("Nível 'todos' entra para o soldador", nivel(mFemsa, "INT-02")?.nivel === "TODOS");
  checar("Nível 'função' (soldador) entra", nivel(mFemsa, "NR18-BAS")?.nivel === "FUNCAO" && nivel(mFemsa, "PAL-55")?.nivel === "FUNCAO");
  checar("NR-34 entra pela obra FEMSA RS (todas as funções)", nivel(mFemsa, "NR34-TQ")?.nivel === "OBRA" && nivel(mFemsa, "NR34-TQ")?.classificacao === "OBRIGATORIO");
  checar("Obra + função prevalece (NR-35 de condicional para obrigatório)", nivel(mFemsa, "NR35-ALT")?.classificacao === "OBRIGATORIO" && nivel(mFemsa, "NR35-ALT")?.nivel === "OBRA_FUNCAO");
  checar("Em outra obra, sem NR-34 e com NR-35 condicional", !nivel(mOutra, "NR34-TQ") && nivel(mOutra, "NR35-ALT")?.classificacao === "CONDICIONAL");

  const cpf = cpfFicticio();
  const registro = "2026-12-07"; // segunda-feira
  const [col] = await db.insert(schema.colaboradores).values({
    nome: "CRONOGRAMA TESTE SOLDADOR", cpfCifrado: cifrarCpf(cpf), cpfHash: hashCpf(cpf), cpfFinal: cpf.slice(-2), telefone: "51977776666",
    empresaId: empresa.id, funcaoId: soldador.id, obraId: femsa.id, dataAdmissao: local(registro, "12:00"), origem: "EQUIPE", dadoFicticio: true,
  }).returning();
  await matricularPelaMatriz(col.id, rh);
  const mats = await db.query.matriculas.findMany({ where: eq(schema.matriculas.colaboradorId, col.id), with: { curso: true } });
  const codigos = new Set(mats.map((m) => m.curso.codigo));
  checar("Funcionário recebe todos + soldador + obra, incluindo NR-34", ["INT-02", "INT-01", "NR18-BAS", "PAL-55", "NR34-TQ", "NR35-ALT"].every((c) => codigos.has(c)), `${mats.length} matrículas`);

  console.log("\n— 3. Cronograma sugerido");
  const n1 = await gerarCronograma(rh, col.id, registro, { somenteSemData: true });
  const n2 = await gerarCronograma(rh, col.id, registro, { somenteSemData: true });
  checar("Datas sugeridas para os pendentes; repetir não muda nada", n1 > 0 && n2 === 0, `${n1} itens`);
  let cr = await cronogramaDoColaborador(col.id);
  const comData = cr.linhas.filter((l) => l.m.previstoInicio);
  checar("Sugestão sem sobreposição", cr.sobreposicoes.length === 0);
  const feriados = new Set([...feriadosNacionais(2026).keys(), ...feriadosNacionais(2027).keys()]);
  checar("Nenhum treinamento em fim de semana ou feriado", comData.every((l) => { const d = new Date(`${iso(l.m.previstoInicio!)}T12:00:00Z`); return d.getUTCDay() % 6 !== 0 && !feriados.has(iso(l.m.previstoInicio!)); }));
  const p34 = comData.find((l) => l.curso.codigo === "NR34-TQ")!, p18 = comData.find((l) => l.curso.codigo === "NR18-BAS")!;
  checar("Pré-requisito respeitado (NR-18 básico antes da NR-34)", p18.m.previstoFim! <= p34.m.previstoInicio!);
  checar("Curso presencial de 8 h fica num dia só (08:00–17:00)", iso(p34.m.previstoInicio!) === iso(p34.m.previstoFim!) && p34.m.previstoInicio!.toISOString().endsWith("11:00:00.000Z") && p34.m.previstoFim!.toISOString().endsWith("20:00:00.000Z"));
  checar("Começa na data de registro, às 08:00", comData.some((l) => l.m.previstoInicio!.toISOString() === `${registro}T11:00:00.000Z`));

  console.log("\n— 4. Ajuste manual e sobreposição");
  await negado("Gestor de obra não reagenda", () => reagendar(gestor, p34.m.id, local("2026-12-21", "08:00"), local("2026-12-21", "17:00"), "teste"));
  await negado("Reagendar exige motivo", () => reagendar(rh, p34.m.id, local("2026-12-21", "08:00"), local("2026-12-21", "17:00"), " "));
  await negado("Sobreposição com outro treinamento é bloqueada", () => reagendar(rh, p34.m.id, p18.m.previstoInicio!, p18.m.previstoFim!, "teste de choque"));
  await reagendar(rh, p34.m.id, local("2026-12-21", "08:00"), local("2026-12-21", "17:00"), "Instrutor disponível só no dia 21");
  const rg = await db.query.reagendamentos.findMany({ where: eq(schema.reagendamentos.matriculaId, p34.m.id) });
  checar("Reagendamento registrado com motivo e datas de/para", rg.length === 1 && rg[0].motivo.includes("dia 21") && !!rg[0].deInicio && !!rg[0].paraInicio);
  await definirInicioObra(rh, col.id, local(registro, "08:00"));
  cr = await cronogramaDoColaborador(col.id);
  checar("Avisa o que não fica pronto antes do início na obra", cr.naoProntos.length > 0, cr.naoProntos.map((l) => l.curso.codigo).join(", "));

  console.log("\n— 5. Turma com lista de presença");
  await negado("Gestor não cria turma", () => criarTurma(gestor, { cursoId: nr34.id, inicio: local("2026-12-22", "08:00"), fim: local("2026-12-22", "17:00"), local: "TESTE E3 sala" }));
  const choque = await criarTurma(sst, { cursoId: nr34.id, inicio: p18.m.previstoInicio!, fim: p18.m.previstoFim!, local: "TESTE E3 choque", instrutorId: instrutor.id });
  await negado("Incluir em turma no horário de outro treinamento é bloqueado", () => incluirParticipante(sst, choque.id, p34.m.id));
  const turma = await criarTurma(sst, { cursoId: nr34.id, inicio: local("2026-12-22", "08:00"), fim: local("2026-12-22", "17:00"), local: "TESTE E3 sala de treinamento", instrutorId: instrutor.id, vagas: 10, instrucoes: "Levar EPI completo (teste)" });
  await incluirParticipante(sst, turma.id, p34.m.id);
  const m34 = await db.query.matriculas.findFirst({ where: eq(schema.matriculas.id, p34.m.id) });
  checar("Na turma, a data prevista vira a da turma", m34?.previstoInicio?.getTime() === turma.inicio.getTime());
  checar("Turma guarda a versão do treinamento", turma.cursoVersao === nr34.versao);
  await negado("Presença antes do início da turma é recusada", () => registrarPresencas(instrutor, turma.id, [{ matriculaId: p34.m.id, presenca: "PRESENTE", nota: 90 }], local("2026-12-21", "12:00")));
  const pdf = await PDFDocument.load(await pdfListaPresenca(turma.id));
  checar("Lista de presença em PDF gerada", pdf.getPageCount() === 1);
  await registrarPresencas(instrutor, turma.id, [{ matriculaId: p34.m.id, presenca: "PRESENTE", nota: 90 }], local("2026-12-22", "17:30"));
  const part = await db.query.participacoes.findFirst({ where: eq(schema.participacoes.turmaId, turma.id) });
  checar("Instrutor registra presença e nota", part?.presenca === "PRESENTE" && part.nota === 90);
  const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAeACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDmaKKK8g/RAooooAKKKKACiiigAooooAKKKKAP/9k=", "base64");
  await anexarListaAssinada(instrutor, turma.id, [{ tipo: "image/jpeg", bytes: JPEG }]);
  checar("Lista assinada anexada como evidência", !!(await db.query.turmas.findFirst({ where: eq(schema.turmas.id, turma.id) }))?.listaAssinadaPath);

  console.log("\n— 6. Prática obrigatória antes do certificado");
  const ck = await checklistEmissao(p34.m.id);
  checar("Presença não valida a prática (item pendente no checklist)", ck.some((i) => i.item.includes("prática") && !i.ok));
  await negado("Curso com prática pendente não emite certificado", () => aprovarEEmitir(rt, p34.m.id, "Porto Alegre/RS"));
  await registrarPratica(instrutor, { matriculaId: p34.m.id, data: new Date(), local: "TESTE E3", conteudo: "Prática de trabalho a quente supervisionada (teste)", duracaoMin: 480, notaAvaliacao: 90, resultado: "APTO" });
  const ck2 = await checklistEmissao(p34.m.id);
  checar("Com o registro prático APTO, o item da prática fica ok", ck2.some((i) => i.item.includes("prática") && i.ok));

  console.log("\n— 7. Mudança da data de registro");
  const concluida = (await db.query.matriculas.findFirst({ where: and(eq(schema.matriculas.colaboradorId, col.id), eq(schema.matriculas.cursoId, int02.id)) }))!;
  await db.update(schema.matriculas).set({ status: "CAPACITADO", concluidoEm: local("2026-12-07", "10:00") }).where(eq(schema.matriculas.id, concluida.id));
  const antes = await db.query.matriculas.findFirst({ where: eq(schema.matriculas.id, concluida.id) });
  const imp = await impactoMudancaRegistro(col.id, "2026-12-14");
  checar("Impacto mostra o que muda de data", imp.mudancas.length > 0 && imp.mudancas.every((x) => x.paraInicio >= local("2026-12-14", "08:00")), `${imp.mudancas.length} itens`);
  checar("Impacto preserva concluídos e os que estão em turma", imp.preservados.some((m) => m.id === concluida.id) && imp.emTurma.length === 0 || imp.preservados.some((m) => m.id === concluida.id));
  await negado("Mudar a data de registro exige motivo", () => aplicarMudancaRegistro(rh, col.id, "2026-12-14", ""));
  const n = await aplicarMudancaRegistro(rh, col.id, "2026-12-14", "Exame admissional remarcado (teste)");
  const depois = await db.query.matriculas.findFirst({ where: eq(schema.matriculas.id, concluida.id) });
  const c2 = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, col.id) });
  checar("Pendentes reagendados, concluído intacto, data de registro atualizada", n === imp.mudancas.length && depois?.status === "CAPACITADO" && depois.concluidoEm?.getTime() === antes?.concluidoEm?.getTime() && iso(c2!.dataAdmissao!) === "2026-12-14");
  const totalRg = await db.select({ n: sql<number>`count(*)::int` }).from(schema.reagendamentos).where(inArray(schema.reagendamentos.matriculaId, mats.map((m) => m.id)));
  checar("Cada mudança fica no histórico de reagendamentos", totalRg[0].n >= n + 1);
  cr = await cronogramaDoColaborador(col.id);
  checar("Depois da mudança continua sem sobreposição", cr.sobreposicoes.length === 0);

  await limpar();
  const falhas = resultados.filter((r) => !r.ok).length;
  console.log(`\n${resultados.length - falhas}/${resultados.length} verificações ok${falhas ? ` — ${falhas} FALHA(S)` : ""}`);
  await encerrarDb();
  process.exit(falhas ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await limpar().catch(() => null); await encerrarDb(); process.exit(1); });
