// ETAPA 1 — Base unificada: segurança (RLS e permissões por perfil), candidatura e questionário versionado,
// escopo da liderança, login por CPF e numeração de certificados. Só dados FICTÍCIOS.
// Uso: npm run test:etapa1   (com o servidor local rodando em BASE_URL, testa também a API)
import "../db/carregar-env";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { SignJWT } from "jose";
import { db, encerrarDb, schema } from "../db";
import type { Ator, Perfil } from "../lib/permissoes";
import { usuarioPorLogin } from "../lib/servicos/acesso";
import { proximoNumero } from "../lib/servicos/certificacao";
import { ampliarEscopo, atorVeObra, obrasDaLideranca, revogarEscopo } from "../lib/servicos/escopo";
import { listarColaboradores } from "../lib/servicos/painel";
import { registrarAlocacao } from "../lib/servicos/cadastro";
import {
  cadastrarCandidato, candidaturaDoCandidato, decidirCandidatura, fichaCandidatura, listarCandidaturas, novaVersao,
  publicarVersao, salvarCandidatura, salvarRascunhoQuestionario, versaoPublicadaDaFuncao,
} from "../lib/servicos/selecao";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const resultados: { ok: boolean }[] = [];
function checar(cenario: string, cond: boolean, detalhe = "") {
  resultados.push({ ok: cond });
  console.log(`${cond ? "✔" : "✘"} ${cenario}${detalhe ? ` — ${detalhe}` : ""}`);
}
async function negado(cenario: string, fn: () => Promise<unknown>) {
  try { await fn(); checar(cenario, false, "deveria ter sido negado"); } catch (e) { checar(cenario, true, (e as Error).message); }
}
async function permitido(cenario: string, fn: () => Promise<unknown>) {
  try { await fn(); checar(cenario, true); } catch (e) { checar(cenario, false, (e as Error).message); }
}
function cpfFicticio() {
  const n = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  const dv = (b: number[]) => { const r = (b.reduce((a, d, i) => a + d * (b.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(n); return [...n, d1, dv([...n, d1])].join("");
}
async function ator(email: string): Promise<Ator> {
  const u = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, email) });
  if (!u) throw new Error(`Rode o seed antes: ${email}`);
  return { id: u.id, nome: u.nome, perfil: u.perfil as Perfil, colaboradorId: u.colaboradorId, pessoaId: u.pessoaId };
}
const atorDe = (u: typeof schema.usuarios.$inferSelect): Ator => ({ id: u.id, nome: u.nome, perfil: u.perfil as Perfil, colaboradorId: u.colaboradorId, pessoaId: u.pessoaId });

async function limpar() {
  const pessoas = await db.query.pessoas.findMany({ where: like(schema.pessoas.nome, "CANDIDATO TESTE%") });
  const ids = pessoas.map((p) => p.id);
  if (ids.length) {
    const cands = await db.query.candidaturas.findMany({ where: inArray(schema.candidaturas.pessoaId, ids) });
    if (cands.length) await db.delete(schema.candidaturaEventos).where(inArray(schema.candidaturaEventos.candidaturaId, cands.map((c) => c.id)));
    await db.delete(schema.candidaturas).where(inArray(schema.candidaturas.pessoaId, ids));
    await db.delete(schema.usuarios).where(inArray(schema.usuarios.pessoaId, ids));
    await db.delete(schema.pessoas).where(inArray(schema.pessoas.id, ids));
  }
  const obras = await db.query.obras.findMany({ where: like(schema.obras.codigo, "E1-%") });
  if (obras.length) {
    const oids = obras.map((o) => o.id);
    await db.delete(schema.usuarioEscopos).where(inArray(schema.usuarioEscopos.referenciaId, oids));
    await db.delete(schema.alocacoes).where(inArray(schema.alocacoes.obraId, oids));
    await db.update(schema.colaboradores).set({ obraId: null }).where(inArray(schema.colaboradores.obraId, oids));
    await db.delete(schema.obras).where(inArray(schema.obras.id, oids));
  }
  // versões de teste do questionário do soldador (as de exemplo ficam)
  const qs = await db.query.questionarioVersoes.findMany({ where: sql`${schema.questionarioVersoes.instrucoes} = 'TESTE E1'` });
  for (const v of qs) {
    await db.update(schema.candidaturas).set({ questionarioVersaoId: null }).where(eq(schema.candidaturas.questionarioVersaoId, v.id));
    await db.delete(schema.questionarioVersoes).where(eq(schema.questionarioVersoes.id, v.id));
  }
  await db.update(schema.questionarioVersoes).set({ status: "PUBLICADA" }).where(and(eq(schema.questionarioVersoes.numero, 1), eq(schema.questionarioVersoes.status, "ARQUIVADA")));
  await db.delete(schema.certificadosLegado).where(eq(schema.certificadosLegado.id, "teste-e1-legado"));
}

async function main() {
  await limpar();
  const [admin, rh, sst, instrutor, rt, gestor, direcao] = await Promise.all(
    ["admin", "rh", "sst", "instrutor", "rt", "gestor", "direcao"].map((p) => ator(`${p}@palla.teste`)),
  );
  const soldador = await db.query.funcoes.findFirst({ where: eq(schema.funcoes.codigo, "SOLDADOR") });
  if (!soldador) throw new Error("Função SOLDADOR ausente");

  console.log("\n— 1. Banco: Row Level Security");
  const tabelas = (await db.execute(sql`select tablename, rowsecurity from pg_tables where schemaname = current_schema()`)).rows as { tablename: string; rowsecurity: boolean }[];
  const semRls = tabelas.filter((t) => !t.rowsecurity).map((t) => t.tablename);
  checar(`RLS ligado em todas as ${tabelas.length} tabelas`, semRls.length === 0, semRls.join(", "));
  // Simula a API pública do Supabase (papel sem política) com GRANT dado por engano: precisa enxergar zero linhas.
  await db.execute(sql`do $$ begin if not exists (select 1 from pg_roles where rolname = 'anon_teste') then create role anon_teste nologin; end if; end $$`);
  await db.execute(sql.raw("grant usage on schema public to anon_teste; grant select on all tables in schema public to anon_teste"));
  const vistos = await db.transaction(async (tx) => {
    await tx.execute(sql`set local role anon_teste`);
    const r = await tx.execute(sql`select (select count(*) from usuarios)::int as u, (select count(*) from colaboradores)::int as c, (select count(*) from documentos)::int as d`);
    return r.rows[0] as { u: number; c: number; d: number };
  });
  checar("Acesso externo (papel sem política) não lê nenhuma linha, mesmo com GRANT", vistos.u + vistos.c + vistos.d === 0, JSON.stringify(vistos));
  await db.execute(sql`revoke all on all tables in schema public from anon_teste`);

  console.log("\n— 2. Candidato A: cadastro, rascunho, retomada e envio (questionário v1)");
  const cpfA = cpfFicticio();
  const a = await cadastrarCandidato({ nome: "CANDIDATO TESTE A", cpf: cpfA, telefone: "11912345678", senha: "senha-teste-1", confirma: "senha-teste-1", aceite: true });
  const atorA = atorDe(a.usuario);
  checar("Candidatura começa como rascunho com aceite do aviso registrado", a.cand.status === "RASCUNHO" && !!a.cand.avisoAceitoEm && !!a.cand.avisoPrivacidadeVersao);
  const v1 = await versaoPublicadaDaFuncao(soldador.id);
  checar("Soldador tem questionário publicado (exemplo)", !!v1, v1 ? `v${v1.numero}, ${v1.perguntas.length} perguntas` : "");
  await salvarCandidatura(atorA, a.cand.id, { funcaoId: soldador.id, cidade: "Porto Alegre" }, {}, false);
  const p1 = v1!.perguntas[0];
  await salvarCandidatura(atorA, a.cand.id, { funcaoId: soldador.id, cidade: "Porto Alegre", uf: "RS" }, { [p1.id]: p1.opcoes[2].id }, false);
  const retomada = await candidaturaDoCandidato(atorA, a.cand.id);
  checar("Rascunho salvo e retomado com a resposta e a versão v1", retomada.status === "RASCUNHO" && retomada.respostas?.[p1.id] === p1.opcoes[2].id && retomada.questionarioVersaoId === v1!.id);
  try { await salvarCandidatura(atorA, a.cand.id, { funcaoId: soldador.id, cidade: "Porto Alegre", uf: "RS" }, {}, true); checar("Envio incompleto é recusado", false); }
  catch (e) { checar("Envio incompleto é recusado e o rascunho fica salvo", (e as Error).message.startsWith("Rascunho salvo"), (e as Error).message); }
  const respostas: Record<string, string | string[]> = {};
  for (const p of v1!.perguntas) respostas[p.id] = p.tipo === "TEXTO" ? "Soldei estruturas na obra X" : p.tipo === "MULTIPLA" ? [p.opcoes[0].id, p.opcoes[1].id] : p.opcoes[0].id;
  const env = await salvarCandidatura(atorA, a.cand.id, { funcaoId: soldador.id, cidade: "Porto Alegre", uf: "RS", experiencia: "5 anos", disponibilidade: "imediata" }, respostas, true);
  checar("Candidatura enviada com nota de apoio calculada", env.enviada && env.nota !== null, `nota ${env.nota}`);
  await negado("Candidatura enviada não pode mais ser alterada pelo candidato", () => salvarCandidatura(atorA, a.cand.id, { funcaoId: soldador.id }, {}, false));

  console.log("\n— 3. RH publica a versão 2; a candidatura antiga continua na versão 1");
  const v2 = await novaVersao(rh, v1!.questionarioId);
  const pergsV2 = v2.perguntas.map((p, i) => (i === 0 ? { ...p, texto: `${p.texto} (revisada v2)` } : p));
  await salvarRascunhoQuestionario(rh, v2.id, { instrucoes: "TESTE E1", perguntas: pergsV2 });
  await publicarVersao(rh, v2.id);
  const atual = await versaoPublicadaDaFuncao(soldador.id);
  checar("Versão publicada agora é a v2", atual?.id === v2.id, `v${atual?.numero}`);
  const fichaA = await fichaCandidatura(rh, a.cand.id);
  checar("Ficha do candidato A mostra a v1 com o texto original", fichaA.versao?.id === v1!.id && fichaA.versao.perguntas[0].texto === p1.texto, `v${fichaA.versao?.numero}`);
  await negado("Versão publicada não pode ser editada", () => salvarRascunhoQuestionario(rh, v2.id, { instrucoes: "x", perguntas: pergsV2 }));

  console.log("\n— 4. Candidato B não abre a candidatura do A");
  const b = await cadastrarCandidato({ nome: "CANDIDATO TESTE B", cpf: cpfFicticio(), telefone: "11987654321", email: `b${Date.now()}@teste.local`, senha: "senha-teste-2", confirma: "senha-teste-2", aceite: true });
  const atorB = atorDe(b.usuario);
  await salvarCandidatura(atorB, b.cand.id, { funcaoId: soldador.id }, {}, false);
  const candB = await candidaturaDoCandidato(atorB, b.cand.id);
  checar("Candidato B recebe a versão atual (v2)", candB.questionarioVersaoId === v2.id);
  await negado("Serviço: B lendo a candidatura de A", () => candidaturaDoCandidato(atorB, a.cand.id));
  await negado("Serviço: B salvando na candidatura de A", () => salvarCandidatura(atorB, a.cand.id, {}, {}, false));
  await negado("Serviço: perfil da equipe usando a rota do candidato", () => candidaturaDoCandidato(rh, a.cand.id));
  try {
    const segredo = new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
    const token = async (id: string) => new SignJWT({ sub: id }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(segredo);
    const get = async (uid: string, cid: string) => fetch(`${BASE}/api/candidatura/${cid}`, { headers: { cookie: `palla_sessao=${await token(uid)}` }, redirect: "manual" });
    const rA = await get(a.usuario.id, a.cand.id);
    const rB = await get(b.usuario.id, a.cand.id);
    const rSem = await fetch(`${BASE}/api/candidatura/${a.cand.id}`, { redirect: "manual" });
    checar("API: dono lê a própria candidatura (200)", rA.status === 200, `${rA.status}`);
    checar("API: candidato B pedindo a candidatura de A recebe 404", rB.status === 404, `${rB.status}`);
    checar("API: sem login é barrado", rSem.status === 307 || rSem.status === 401 || rSem.status === 302, `${rSem.status}`);
  } catch (e) {
    console.log(`(API não testada: servidor local fora do ar em ${BASE} — ${(e as Error).message})`);
  }

  console.log("\n— 5. Login por CPF");
  const pelaCpf = await usuarioPorLogin(cpfA.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4"));
  checar("Candidato sem e-mail é encontrado pelo CPF (com ou sem pontuação)", pelaCpf?.id === a.usuario.id);
  checar("CPF inválido não encontra ninguém", (await usuarioPorLogin("123.456.789-00")) === undefined);

  console.log("\n— 6. Permissões por perfil (permitido × negado)");
  for (const [nome, x] of [["ADMIN", admin], ["RH", rh], ["DIREÇÃO", direcao]] as const) await permitido(`${nome} vê o painel de seleção`, () => listarCandidaturas(x));
  for (const [nome, x] of [["SST", sst], ["INSTRUTOR", instrutor], ["RESP. TÉCNICO", rt], ["GESTOR", gestor], ["CANDIDATO", atorA]] as const) await negado(`${nome} não vê o painel de seleção`, () => listarCandidaturas(x));
  await negado("Direção não decide candidatura", () => decidirCandidatura(direcao, a.cand.id, "EM_AVALIACAO", ""));
  await negado("SST não decide candidatura", () => decidirCandidatura(sst, a.cand.id, "EM_AVALIACAO", ""));
  await negado("RH não aprova sem motivo", () => decidirCandidatura(rh, a.cand.id, "APROVADA", ""));
  await permitido("RH passa para em avaliação", () => decidirCandidatura(rh, a.cand.id, "EM_AVALIACAO", ""));
  await permitido("RH aprova com motivo", () => decidirCandidatura(rh, a.cand.id, "APROVADA", "Experiência comprovada em MIG/MAG"));
  await negado("Transição inválida (aprovada → enviada)", () => decidirCandidatura(rh, a.cand.id, "ENVIADA", "x"));
  const hist = await db.query.candidaturaEventos.findMany({ where: eq(schema.candidaturaEventos.candidaturaId, a.cand.id) });
  checar("Histórico registra quem decidiu e o motivo", hist.some((h) => h.para === "APROVADA" && h.porNome === rh.nome && !!h.motivo), `${hist.length} eventos`);
  await negado("SST não edita questionário", () => novaVersao(sst, v1!.questionarioId));
  await negado("Direção não edita questionário", () => novaVersao(direcao, v1!.questionarioId));
  await negado("RH não amplia escopo da liderança", () => ampliarEscopo(rh, { usuarioId: gestor.id, obraId: "x", validoAte: null, motivo: "x" }));

  console.log("\n— 7. Escopo da liderança por obra e alocação");
  const [o1] = await db.insert(schema.obras).values({ codigo: "E1-OBRA-1", nome: "Obra teste 1", gestorId: gestor.id }).returning();
  const [o2] = await db.insert(schema.obras).values({ codigo: "E1-OBRA-2", nome: "Obra teste 2" }).returning();
  checar("Gestor vê a obra que gere", await atorVeObra(gestor, o1.id));
  checar("Gestor NÃO vê outra obra", !(await atorVeObra(gestor, o2.id)));
  const colab = await db.query.colaboradores.findFirst();
  if (colab) {
    const obraAntes = colab.obraId;
    await db.update(schema.colaboradores).set({ obraId: o2.id }).where(eq(schema.colaboradores.id, colab.id));
    await registrarAlocacao(admin, colab.id, o2.id, colab.funcaoId, "teste E1");
    const lista = await listarColaboradores({}, await obrasDaLideranca(gestor.id));
    checar("Lista do gestor não traz colaborador alocado em outra obra", !lista.some((c) => c.id === colab.id));
    const ontem = new Date(Date.now() - 864e5);
    const e1 = await ampliarEscopo(admin, { usuarioId: gestor.id, obraId: o2.id, validoAte: ontem, motivo: "cobertura de férias (vencida)" });
    checar("Autorização vencida não amplia o acesso", !(await atorVeObra(gestor, o2.id)));
    await revogarEscopo(admin, e1.id);
    const e2 = await ampliarEscopo(admin, { usuarioId: gestor.id, obraId: o2.id, validoAte: new Date(Date.now() + 7 * 864e5), motivo: "cobertura de férias" });
    checar("Autorização vigente amplia o acesso à outra obra", await atorVeObra(gestor, o2.id));
    await revogarEscopo(admin, e2.id);
    checar("Autorização revogada retira o acesso", !(await atorVeObra(gestor, o2.id)));
    const alocs = await db.query.alocacoes.findMany({ where: eq(schema.alocacoes.colaboradorId, colab.id) });
    checar("Mudança de obra preserva o histórico de alocações", alocs.filter((x) => !x.fim).length === 1 && alocs.length >= 1, `${alocs.length} alocações`);
    await db.delete(schema.alocacoes).where(and(eq(schema.alocacoes.colaboradorId, colab.id), eq(schema.alocacoes.obraId, o2.id)));
    await db.update(schema.alocacoes).set({ fim: null }).where(and(eq(schema.alocacoes.colaboradorId, colab.id), sql`${schema.alocacoes.fim} is not null`));
    await db.update(schema.colaboradores).set({ obraId: obraAntes }).where(eq(schema.colaboradores.id, colab.id));
  }

  console.log("\n— 8. Numeração continua a série do sistema anterior");
  const ano = new Date().getFullYear();
  await db.insert(schema.certificadosLegado).values({ id: "teste-e1-legado", codigo: `PALLA-${ano}-000900`, participante: "TESTE", cursoNome: "Teste", status: "EMITIDO", emitidoEm: new Date() });
  const prox = await proximoNumero("PALLA", ano);
  checar("Próximo número vem depois do maior legado", prox === `PALLA-${ano}-000901`, prox);
  const proxEtapa = await proximoNumero("PALLA-ETAPA", ano);
  checar("Série de comprovantes de etapa não se mistura", proxEtapa.startsWith(`PALLA-ETAPA-${ano}-`) && !proxEtapa.endsWith("000901"), proxEtapa);

  await limpar();
  const falhas = resultados.filter((r) => !r.ok).length;
  console.log(`\n${resultados.length - falhas}/${resultados.length} verificações ok${falhas ? ` — ${falhas} FALHA(S)` : ""}`);
  await encerrarDb();
  process.exit(falhas ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await encerrarDb(); process.exit(1); });
