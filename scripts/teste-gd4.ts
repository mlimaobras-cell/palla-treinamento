// Exportação para o GD4 — dados preenchidos, lacunas em branco, respostas dos documentos, filtro por obra, acesso e auditoria.
// Só dados FICTÍCIOS. Uso: npm run test:gd4   (com o servidor local em BASE_URL, testa também a API)
import "../db/carregar-env";
import { and, desc, eq, inArray, like } from "drizzle-orm";
import { strFromU8, unzipSync } from "fflate";
import { SignJWT } from "jose";
import { db, encerrarDb, schema } from "../db";
import { cifrarCpf, hashCpf } from "../lib/cripto";
import { DADOS_GD4, DOCUMENTOS_GD4 } from "../lib/gd4-modelo";
import type { Ator, Perfil } from "../lib/permissoes";
import { exportarGd4, linhasGd4, pastaDoFuncionario, responder } from "../lib/servicos/gd4";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const resultados: boolean[] = [];
function checar(cenario: string, cond: boolean, detalhe = "") {
  resultados.push(cond);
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
async function ator(p: string): Promise<Ator> {
  const u = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, `${p}@palla.teste`) });
  if (!u) throw new Error(`Rode o seed: ${p}`);
  return { id: u.id, nome: u.nome, perfil: u.perfil as Perfil, colaboradorId: u.colaboradorId };
}

async function limpar() {
  const cids = (await db.query.colaboradores.findMany({ where: like(schema.colaboradores.nome, "GD4 TESTE%") })).map((c) => c.id);
  if (cids.length) {
    for (const t of [schema.certificadosLegado, schema.documentos, schema.assinaturasTermo, schema.matriculas, schema.alocacoes] as const) await db.delete(t).where(inArray(t.colaboradorId, cids));
    await db.delete(schema.colaboradores).where(inArray(schema.colaboradores.id, cids));
  }
  const pids = (await db.query.pessoas.findMany({ where: like(schema.pessoas.nome, "GD4 TESTE%") })).map((p) => p.id);
  if (pids.length) {
    await db.delete(schema.candidaturas).where(inArray(schema.candidaturas.pessoaId, pids));
    await db.delete(schema.pessoas).where(inArray(schema.pessoas.id, pids));
  }
  await db.delete(schema.obras).where(like(schema.obras.codigo, "GD4-%"));
}

async function main() {
  await limpar();
  const [admin, rh, sst, gestor, direcao, rt, instrutor] = await Promise.all(["admin", "rh", "sst", "gestor", "direcao", "rt", "instrutor"].map(ator));
  const [obraA] = await db.insert(schema.obras).values({ codigo: "GD4-A", nome: "Obra A (fictícia)", gestorId: gestor.id }).returning();
  const [obraB] = await db.insert(schema.obras).values({ codigo: "GD4-B", nome: "Obra B (fictícia)" }).returning();
  const empresa = (await db.query.empresas.findFirst())!;
  const funcao = async (codigo: string) => (await db.query.funcoes.findFirst({ where: eq(schema.funcoes.codigo, codigo) }))!;
  const curso = async (codigo: string) => (await db.query.cursos.findFirst({ where: eq(schema.cursos.codigo, codigo) }))!;
  const item = async (codigo: string) => (await db.query.itensAdmissionais.findFirst({ where: eq(schema.itensAdmissionais.codigo, codigo) }))!;
  const dias = (d: number) => new Date(Date.now() + d * 864e5);
  const montador = await funcao("MONTADOR");
  const novo = async (nome: string, extra: Partial<typeof schema.colaboradores.$inferInsert> = {}) => {
    const cpf = cpfFicticio();
    const [c] = await db.insert(schema.colaboradores).values({ nome: `GD4 TESTE ${nome}`, cpfCifrado: cifrarCpf(cpf), cpfHash: hashCpf(cpf), cpfFinal: cpf.slice(-2), empresaId: empresa.id, funcaoId: montador.id, obraId: obraA.id, dadoFicticio: true, ...extra }).returning();
    return { ...c, cpf };
  };
  const doc = (colaboradorId: string, d: Partial<typeof schema.documentos.$inferInsert>) =>
    db.insert(schema.documentos).values({ colaboradorId, tipo: "OUTRO", descricao: "teste", status: "CONFERIDO", ...d });

  const [pessoa] = await db.insert(schema.pessoas).values({ nome: "GD4 TESTE COMPLETO" }).returning();
  await db.insert(schema.candidaturas).values({ pessoaId: pessoa.id, uf: "SP" });
  const completo = await novo("COMPLETO", { pessoaId: pessoa.id, cargo: "Montador N2 & <líder>", dataNascimento: new Date("1990-03-01T12:00:00Z"), dataAdmissao: new Date("2026-11-03T12:00:00Z") });
  const vazio = await novo("VAZIO", { obraId: obraB.id });
  const pendencias = await novo("PENDENCIAS");
  await novo("DESLIGADO", { desligadoEm: new Date() });
  await novo("AFASTADO", { afastadoDesde: new Date() });

  await db.insert(schema.alocacoes).values({ colaboradorId: completo.id, obraId: obraA.id, funcaoId: montador.id, liderId: sst.id, inicio: new Date() });
  const pasta = "Pastinha/01 - GD4 TESTE COMPLETO";
  await doc(completo.id, { tipo: "ASO", emitidoEm: dias(-10), validoAte: dias(300), asoResultado: "APTO", caminhoOriginal: `${pasta}/5 - Exames/aso.pdf` });
  await doc(completo.id, { tipo: "ADMISSIONAL", itemAdmissionalId: (await item("REGISTRO")).id });
  await doc(completo.id, { descricao: "Ordem de serviço de segurança" });
  await doc(completo.id, { tipo: "FICHA_EPI" });
  await db.insert(schema.matriculas).values([
    { colaboradorId: completo.id, cursoId: (await curso("NR06-EPI")).id, classificacao: "OBRIGATORIO", status: "CAPACITADO", validoAte: dias(100) },
    { colaboradorId: completo.id, cursoId: (await curso("NR18-BAS")).id, classificacao: "OBRIGATORIO", status: "CAPACITADO", validoAte: dias(-1) },
  ]);
  await doc(completo.id, { tipo: "CERTIFICADO_EXTERNO", descricao: "Certificado NR-35", validoAte: dias(50) });
  await db.insert(schema.certificadosLegado).values({ id: "gd4-teste", codigo: "GD4-TESTE-1", colaboradorId: completo.id, participante: "x", cursoCodigo: "NR-10", cursoNome: "Segurança em eletricidade", status: "EMITIDO", proximaReciclagem: "2099-01-01", emitidoEm: new Date() });

  await doc(pendencias.id, { tipo: "ASO", emitidoEm: dias(-400), validoAte: dias(30), asoResultado: "APTO" });
  await doc(pendencias.id, { tipo: "ASO", emitidoEm: dias(-5), validoAte: dias(300), asoResultado: "INAPTO" });
  await doc(pendencias.id, { tipo: "ADMISSIONAL", itemAdmissionalId: (await item("REGISTRO")).id, status: "REJEITADO" });
  await doc(pendencias.id, { tipo: "FICHA_EPI", status: "PENDENTE_CONFERENCIA" });
  await db.insert(schema.certificadosLegado).values([
    { id: "gd4-teste-2", codigo: "GD4-TESTE-2", colaboradorId: pendencias.id, participante: "x", cursoCodigo: "NR-35", cursoNome: "Trabalho em altura", status: "EMITIDO", proximaReciclagem: "2020-01-01", emitidoEm: new Date() },
    { id: "gd4-teste-3", codigo: "GD4-TESTE-3", colaboradorId: pendencias.id, participante: "x", cursoCodigo: "NR-10", cursoNome: "x", status: "REVOGADO", emitidoEm: new Date() },
  ]);

  const linhas = (await linhasGd4(rh, { incluirFicticios: true })).filter((l) => String(l.dados.nome).startsWith("GD4 TESTE"));
  const de = (id: string) => linhas.find((l) => l.colaboradorId === id)!;
  const resp = (id: string, titulo: string) => de(id).documentos[DOCUMENTOS_GD4.findIndex((d) => d.titulo === titulo)];

  console.log("\n— 1. Dados do colaborador");
  const c = de(completo.id).dados;
  checar("CPF completo e formatado", String(c.cpf).replace(/\D/g, "") === completo.cpf && /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(String(c.cpf)));
  checar("Datas saem no dia certo", (c.nascimento as Date).toISOString().startsWith("1990-03-01T00") && (c.admissao as Date).toISOString().startsWith("2026-11-03T00"));
  checar("Cargo, obra, líder, UF e pasta vêm do Portal", c.funcao === completo.cargo && c.obra === "GD4-A · Obra A (fictícia)" && c.responsavel === sst.nome && c.estado === "SP" && c.pasta === pasta);
  checar("Sem líder, o responsável é o gestor da obra", de(pendencias.id).dados.responsavel === gestor.nome);
  const v = de(vazio.id);
  checar("O que o Portal não tem fica em branco", [v.dados.nascimento, v.dados.admissao, v.dados.estado, v.dados.cracha, v.dados.pasta, v.dados.responsavel].every((x) => x === null));
  checar("Pasta só é lida quando há a subpasta numerada", pastaDoFuncionario("a/b.pdf") === null && pastaDoFuncionario(null) === null);

  console.log("\n— 2. Documentos");
  checar("Conferido e válido: Sim", ["ASO", "Ficha de registro", "Ordem de serviço", "Ficha de EPI", "NR-06", "NR-35", "NR-10"].every((t) => resp(completo.id, t) === "Sim"));
  checar("Treinamento com validade encerrada: Vencido", resp(completo.id, "NR-18") === "Vencido" && resp(pendencias.id, "NR-35") === "Vencido");
  checar("ASO mais novo inapto não vira Sim nem revela o motivo", resp(pendencias.id, "ASO") === null && de(pendencias.id).observacoes.includes("ASO: verificar na ficha") && !/inapto/i.test(de(pendencias.id).observacoes));
  checar("Recusado: Não. Aguardando conferência: em branco, com aviso", resp(pendencias.id, "Ficha de registro") === "Não" && resp(pendencias.id, "Ficha de EPI") === null && de(pendencias.id).observacoes.includes("Ficha de EPI: enviado"));
  checar("Certificado revogado não conta", resp(pendencias.id, "NR-10") === null);
  checar("Sem nenhum registro: em branco, nunca Não", v.documentos.every((x) => x === null || x === "N/A"));
  checar("N/A só quando a matriz não pede e não há registro", responder([], true).resposta === "N/A" && responder([], false).resposta === null && responder(["VENCIDO"], true).resposta === "Vencido");

  console.log("\n— 3. Filtros");
  const soA = await linhasGd4(rh, { obraId: obraA.id, incluirFicticios: true });
  checar("Filtro por obra", soA.length === 2 && !soA.some((l) => l.colaboradorId === vazio.id));
  checar("Desligado nunca entra; afastado só quando pedido", !linhas.some((l) => /DESLIGADO|AFASTADO/.test(String(l.dados.nome))) && (await linhasGd4(rh, { obraId: obraA.id, incluirFicticios: true, incluirAfastados: true })).length === 3);
  checar("Cadastro de teste não sai na exportação real", (await linhasGd4(rh, { obraId: obraA.id })).length === 0);

  console.log("\n— 4. Acesso e auditoria");
  for (const [n, a] of Object.entries({ sst, gestor, direcao, "responsável técnico": rt, instrutor })) await negado(`Perfil ${n} não exporta`, () => exportarGd4(a, { obraId: obraA.id }));
  const r = (await exportarGd4(rh, { obraId: obraA.id, incluirFicticios: true }))!;
  const ev = await db.query.auditoria.findFirst({ where: and(eq(schema.auditoria.acao, "colaboradores.exportados_gd4"), eq(schema.auditoria.entidadeId, obraA.id)), orderBy: desc(schema.auditoria.quando) });
  checar("Auditoria guarda quem, obra e quantidade, sem CPF", ev?.usuarioId === rh.id && (ev.detalhes as { quantidade: number }).quantidade === 2 && !JSON.stringify(ev.detalhes).includes(completo.cpf));
  checar("Obra inexistente não gera arquivo", (await exportarGd4(admin, { obraId: "nao-existe" })) === null);

  console.log("\n— 5. Arquivo Excel");
  const zip = unzipSync(new Uint8Array(r.arquivo));
  const texto = (p: string) => strFromU8(zip[p]);
  const folha = texto("xl/worksheets/sheet1.xml"), tudo = Object.keys(zip).filter((k) => k.endsWith(".xml")).map(texto).join("");
  checar("Todas as colunas do modelo no cabeçalho", [...DADOS_GD4, ...DOCUMENTOS_GD4].every((d) => tudo.includes(d.titulo)) && tudo.includes("Observações") && tudo.includes("Cadastrado no GD4?"));
  checar("Lista de escolha nas respostas", folha.includes('"Sim,Não,N/A,Vencido"') && folha.indexOf("<dataValidations") > folha.indexOf("</sheetData>"));
  checar("Caracteres especiais escapados", tudo.includes("Montador N2 &amp; &lt;líder"));
  if (process.env.SALVAR) (await import("node:fs")).writeFileSync(process.env.SALVAR, Buffer.from(r.arquivo));

  if (await fetch(`${BASE}/login`).then((x) => x.ok, () => false)) {
    const segredo = new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
    const pedir = async (a: Ator | null, q = "") => fetch(`${BASE}/api/colaboradores/exportar-gd4${q}`, { redirect: "manual", headers: a ? { cookie: `palla_sessao=${await new SignJWT({ sub: a.id }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(segredo)}` } : {} });
    const ok = await pedir(rh, `?obra=${obraA.id}`);
    checar("API: RH baixa o Excel", ok.status === 200 && ok.headers.get("content-type")!.includes("spreadsheetml") && Buffer.from(await ok.arrayBuffer()).subarray(0, 2).toString() === "PK" && ok.headers.get("cache-control") === "private, no-store");
    checar("API: gestor 403, sem login vai para a entrada, obra inexistente 404", (await pedir(gestor)).status === 403 && (await pedir(null)).status === 307 && (await pedir(rh, "?obra=x")).status === 404);
  } else console.log(`(API não testada: servidor fora do ar em ${BASE})`);
}

main().then(limpar).catch((e) => { console.error(e); resultados.push(false); }).finally(async () => {
  await encerrarDb();
  const falhas = resultados.filter((x) => !x).length;
  console.log(`\n${resultados.length - falhas} de ${resultados.length} verificações passaram.`);
  process.exit(falhas ? 1 : 0);
});
