// ETAPA 4 — via assinada do certificado, Central de Documentos (revisões, aprovação e acesso por obra), alertas sem
// duplicar, aptidão por atividade, quadro de auditoria e renovação. Só dados FICTÍCIOS.
// Uso: npm run test:etapa4   (com o servidor local em BASE_URL, testa também as negações pela API)
import "../db/carregar-env";
import bcrypt from "bcryptjs";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { SignJWT } from "jose";
import { db, encerrarDb, schema } from "../db";
import { cifrarCpf, hashCpf } from "../lib/cripto";
import type { Ator, Perfil } from "../lib/permissoes";
import { podeAbrirDocumento } from "../lib/servicos/admissao";
import { gerarAlertas, janelaDe } from "../lib/servicos/alertas";
import { aptidaoPorAtividade, quadroAuditoriaObra } from "../lib/servicos/aptidao";
import { anexarViaAssinada, conferirViaAssinada, verificarPublico } from "../lib/servicos/certificacao";
import { aprovarRevisao, categorias, criarDocumentoCentral, listarCentral, novaRevisao, podeVerDocumentoCentral, serieCentral } from "../lib/servicos/central";
import { renovarTreinamento } from "../lib/servicos/cronograma";
import { atorVeObra } from "../lib/servicos/escopo";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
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
const atorDe = (u: typeof schema.usuarios.$inferSelect): Ator => ({ id: u.id, nome: u.nome, perfil: u.perfil as Perfil, colaboradorId: u.colaboradorId });
async function ator(email: string) { const u = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, email) }); if (!u) throw new Error(`Rode o seed: ${email}`); return atorDe(u); }
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000052 00000 n \n0000000101 00000 n \ntrailer<</Size 4/Root 1 0 R>>\nstartxref\n164\n%%EOF");
const arq = () => [{ tipo: "application/pdf", bytes: PDF }];

async function limpar() {
  const obras = await db.query.obras.findMany({ where: like(schema.obras.codigo, "E4-%") });
  const oids = obras.map((o) => o.id);
  const colabs = await db.query.colaboradores.findMany({ where: like(schema.colaboradores.nome, "AUDITORIA TESTE%") });
  const cids = colabs.map((c) => c.id);
  if (cids.length) {
    const mats = await db.query.matriculas.findMany({ where: inArray(schema.matriculas.colaboradorId, cids) });
    if (mats.length) await db.delete(schema.certificados).where(inArray(schema.certificados.matriculaId, mats.map((m) => m.id)));
    await db.delete(schema.documentos).where(inArray(schema.documentos.colaboradorId, cids));
    await db.delete(schema.matriculas).where(inArray(schema.matriculas.colaboradorId, cids));
    await db.delete(schema.alocacoes).where(inArray(schema.alocacoes.colaboradorId, cids));
    await db.delete(schema.colaboradores).where(inArray(schema.colaboradores.id, cids));
  }
  await db.delete(schema.documentos).where(and(eq(schema.documentos.tipo, "CENTRAL"), like(schema.documentos.titulo, "TESTE E4%")));
  await db.delete(schema.alertas).where(like(schema.alertas.titulo, "%TESTE E4%"));
  if (oids.length) {
    await db.delete(schema.alocacoes).where(inArray(schema.alocacoes.obraId, oids));
    await db.delete(schema.obras).where(inArray(schema.obras.id, oids));
  }
  await db.delete(schema.usuarios).where(eq(schema.usuarios.email, "gestor2.e4@palla.teste"));
}

async function main() {
  await limpar();
  const [admin, sst, rt, rh, gestor, direcao, instrutor] = await Promise.all(["admin", "sst", "rt", "rh", "gestor", "direcao", "instrutor"].map((p) => ator(`${p}@palla.teste`)));
  const [u2] = await db.insert(schema.usuarios).values({ nome: "Encarregado outra obra (TESTE)", email: "gestor2.e4@palla.teste", senhaHash: await bcrypt.hash("x-teste-123", 4), perfil: "GESTOR_OBRA" }).returning();
  const gestor2 = atorDe(u2);
  const [obraA] = await db.insert(schema.obras).values({ codigo: "E4-A", nome: "Obra A (fictícia)", gestorId: gestor.id }).returning();
  const [obraB] = await db.insert(schema.obras).values({ codigo: "E4-B", nome: "Obra B (fictícia)", gestorId: gestor2.id }).returning();
  const empresa = (await db.query.empresas.findFirst())!;

  console.log("\n— 1. Banco: tabelas novas com RLS");
  const rls = (await db.execute(sql`select tablename, rowsecurity from pg_tables where schemaname = current_schema() and tablename in ('documento_categorias','alertas','configuracoes')`)).rows as { rowsecurity: boolean }[];
  checar("RLS ligado em categorias, alertas e configurações", rls.length === 3 && rls.every((r) => r.rowsecurity));

  console.log("\n— 2. Central: PGR e PCMSO com revisão e aprovação");
  const cats = await categorias();
  const pgr = cats.find((c) => c.codigo === "PGR")!, pcmso = cats.find((c) => c.codigo === "PCMSO")!;
  await negado("Gestor de obra não cadastra documento", () => criarDocumentoCentral(gestor, { categoriaId: pgr.id, escopo: "OBRA", obraId: obraA.id, titulo: "TESTE E4 PGR", revisao: "00" }, arq()));
  await negado("Escopo obra exige a obra", () => criarDocumentoCentral(sst, { categoriaId: pgr.id, escopo: "OBRA", titulo: "TESTE E4 PGR", revisao: "00" }, arq()));
  const daqui = (d: number) => new Date(Date.now() + d * 864e5);
  const docPgr = await criarDocumentoCentral(sst, { categoriaId: pgr.id, escopo: "OBRA", obraId: obraA.id, empresaId: empresa.id, titulo: "TESTE E4 PGR Obra A", revisao: "00", emitidoEm: new Date(), proximaRevisao: daqui(700), validoAte: daqui(10) }, arq());
  const docPcmso = await criarDocumentoCentral(sst, { categoriaId: pcmso.id, escopo: "OBRA", obraId: obraA.id, empresaId: empresa.id, titulo: "TESTE E4 PCMSO Obra A", revisao: "00", emitidoEm: new Date() }, arq());
  checar("Documento novo entra em revisão (sem vigente)", docPgr.situacaoRevisao === "EM_REVISAO" && !(await serieCentral(sst, docPgr.serieId!))?.vigente);
  await negado("Quem enviou não aprova (categoria exige outra pessoa)", () => aprovarRevisao(sst, docPgr.id));
  await aprovarRevisao(admin, docPgr.id);
  await aprovarRevisao(rh, docPcmso.id);
  checar("Aprovado por outra pessoa vira vigente", (await serieCentral(sst, docPgr.serieId!))?.vigente?.id === docPgr.id);
  const rev1 = await novaRevisao(sst, docPgr.serieId!, { titulo: "TESTE E4 PGR Obra A", revisao: "01", emitidoEm: new Date(), validoAte: daqui(400) }, arq());
  await negado("Não abre duas revisões ao mesmo tempo", () => novaRevisao(sst, docPgr.serieId!, { titulo: "x", revisao: "02" }, arq()));
  const s1 = await serieCentral(sst, docPgr.serieId!);
  checar("Durante a revisão, a vigente continua visível", s1?.vigente?.id === docPgr.id && s1?.emRevisao?.id === rev1.id);

  console.log("\n— 3. Acesso da liderança por obra");
  checar("Encarregado da obra A vê o PGR vigente", (await podeVerDocumentoCentral(gestor, docPgr.id)).ok);
  checar("Encarregado da obra A não vê a revisão em andamento", !(await podeVerDocumentoCentral(gestor, rev1.id)).ok);
  checar("Encarregado da obra B é negado (documento, série e lista)", !(await podeVerDocumentoCentral(gestor2, docPgr.id)).ok && !(await serieCentral(gestor2, docPgr.serieId!)) && !(await listarCentral(gestor2)).some((x) => x.serieId === docPgr.serieId));
  checar("Negação vale também no download (mesma checagem da API)", !(await podeAbrirDocumento(gestor2, docPgr.id)).ok && (await podeAbrirDocumento(gestor, docPgr.id)).ok);
  checar("Direção vê; instrutor não vê PGR (categoria sem o perfil)", (await podeVerDocumentoCentral(direcao, docPgr.id)).ok && !(await podeVerDocumentoCentral(instrutor, docPgr.id)).ok);
  const api = await fetch(`${BASE}/login`, { redirect: "manual" }).then(() => true, () => false);
  if (api) {
    const segredo = new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
    const cookie = async (id: string) => `palla_sessao=${await new SignJWT({ sub: id }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(segredo)}`;
    const rB = await fetch(`${BASE}/api/documentos/${docPgr.id}`, { headers: { cookie: await cookie(gestor2.id) }, redirect: "manual" });
    const rA = await fetch(`${BASE}/api/documentos/${docPgr.id}`, { headers: { cookie: await cookie(gestor.id) }, redirect: "manual" });
    checar("API: download direto negado ao encarregado da obra B (403) e liberado ao da obra A", rB.status === 403 && (rA.status === 200 || rA.status === 302), `${rB.status}/${rA.status}`);
    const link = await fetch(`${BASE}/admin/documentos/${docPgr.serieId}`, { headers: { cookie: await cookie(gestor2.id) }, redirect: "manual" });
    checar("Link compartilhado não abre para o encarregado da obra B", link.status === 404, String(link.status));
    const semLogin = await fetch(`${BASE}/admin/documentos/${docPgr.serieId}`, { redirect: "manual" });
    checar("Link compartilhado exige login", semLogin.status === 307 || semLogin.status === 302, String(semLogin.status));
  } else console.log(`(API não testada: servidor fora do ar em ${BASE})`);

  console.log("\n— 4. Aprovação da revisão e histórico");
  await aprovarRevisao(admin, rev1.id);
  const s2 = await serieCentral(admin, docPgr.serieId!);
  const antiga = s2?.revisoes.find((r) => r.id === docPgr.id);
  checar("Nova revisão vigente; a anterior fica obsoleta com quem aprovou", s2?.vigente?.id === rev1.id && antiga?.situacaoRevisao === "OBSOLETO" && s2!.revisoes.length === 2 && !!s2!.revisoes.find((r) => r.id === rev1.id)?.aprovadoPorNome);
  checar("Encarregado da obra A passa a ver só a revisão 01", (await podeVerDocumentoCentral(gestor, rev1.id)).ok && !(await podeVerDocumentoCentral(gestor, docPgr.id)).ok);

  console.log("\n— 5. Alertas sem duplicar");
  checar("Janela: 10 dias → 15; 5 → 7; hoje → 0; 40 → nenhuma", janelaDe(10, [30, 15, 7, 0]) === 15 && janelaDe(5, [30, 15, 7, 0]) === 7 && janelaDe(0, [30, 15, 7, 0]) === 0 && janelaDe(40, [30, 15, 7, 0]) === null);
  await db.update(schema.documentos).set({ validoAte: daqui(10) }).where(eq(schema.documentos.id, rev1.id));
  const r1 = await gerarAlertas();
  const r2 = await gerarAlertas();
  const al = await db.query.alertas.findMany({ where: like(schema.alertas.titulo, "%TESTE E4 PGR%") });
  checar("Rotina cria o alerta do PGR na janela de 15 dias", al.some((x) => x.janela === 15), `${r1.novos} novos`);
  checar("Rodar de novo no mesmo dia não duplica", r2.novos === 0 && al.filter((x) => x.janela === 15 && x.chave.startsWith("cen-v-")).length === 1);
  await db.update(schema.documentos).set({ validoAte: daqui(5) }).where(eq(schema.documentos.id, rev1.id));
  await gerarAlertas();
  const al2 = await db.query.alertas.findMany({ where: like(schema.alertas.titulo, "%TESTE E4 PGR%") });
  checar("Ao entrar na janela de 7 dias, novo alerta (um por janela)", al2.filter((x) => x.chave.startsWith("cen-v-")).length === 2);
  checar("Sem provedor configurado, o e-mail não sai e o motivo fica registrado", process.env.RESEND_API_KEY ? true : !!r1.motivoSemEmail || r1.emails === 0);

  console.log("\n— 6. Via assinada do certificado");
  const funcao = (await db.query.funcoes.findFirst({ where: eq(schema.funcoes.codigo, "SOLDADOR") }))!;
  const nr18 = (await db.query.cursos.findFirst({ where: eq(schema.cursos.codigo, "NR18-BAS") }))!;
  const cpf = cpfFicticio();
  const [col] = await db.insert(schema.colaboradores).values({ nome: "AUDITORIA TESTE SOLDADOR", cpfCifrado: cifrarCpf(cpf), cpfHash: hashCpf(cpf), cpfFinal: cpf.slice(-2), empresaId: empresa.id, funcaoId: funcao.id, obraId: obraA.id, matriculaRh: "E4-001", dadoFicticio: true }).returning();
  await db.insert(schema.alocacoes).values({ colaboradorId: col.id, obraId: obraA.id, funcaoId: funcao.id, inicio: new Date(), motivo: "teste" });
  const [mat] = await db.insert(schema.matriculas).values({ colaboradorId: col.id, cursoId: nr18.id, classificacao: "OBRIGATORIO", status: "CAPACITADO", concluidoEm: daqui(-700), validoAte: daqui(-5) }).returning();
  const [cert] = await db.insert(schema.certificados).values({
    numero: `TESTE-E4-${Date.now()}`, codigoVerificacao: `E4${Date.now().toString(36).toUpperCase()}`, matriculaId: mat.id, tipo: "INTEGRAL", dataInicio: daqui(-701), dataConclusao: daqui(-700), validoAte: daqui(-5), local: "Teste",
    dadosSnapshot: { colaboradorNome: col.nome, cpfMascarado: "***", cursoCodigo: nr18.codigo, cursoTitulo: nr18.titulo, tipoCurso: "LEGAL", cargaHoraria: 4, cargaOrigem: "LEGAL", modalidade: "PRESENCIAL", normaReferencia: "NR-18", normaVersao: "-", conteudoProgramatico: [], local: "Teste", instrutores: [], responsavelTecnico: null, empresa: { nome: "Palla", cnpj: null }, praticaPendente: false, notaAvaliacao: null, validadeObservacao: null },
    hashSha256: "teste",
  }).returning();
  checar("Certificado novo começa aguardando assinatura", cert.assinaturaSituacao === "AGUARDANDO_ASSINATURA");
  await negado("Gestor de obra não anexa via assinada", () => anexarViaAssinada(gestor, cert.id, arq()));
  const via = await anexarViaAssinada(sst, cert.id, arq());
  await negado("Quem anexou não confere", () => conferirViaAssinada(sst, cert.id, true));
  await negado("Devolver exige motivo", () => conferirViaAssinada(rt, cert.id, false, ""));
  await conferirViaAssinada(rt, cert.id, false, "Falta a assinatura do instrutor (teste)");
  const c1 = await db.query.certificados.findFirst({ where: eq(schema.certificados.id, cert.id) });
  checar("Devolvida volta para 'aguardando assinatura' com o motivo", c1?.assinaturaSituacao === "AGUARDANDO_ASSINATURA" && !!c1.assinaturaMotivo);
  const via2 = await anexarViaAssinada(sst, cert.id, arq());
  await conferirViaAssinada(rt, cert.id, true);
  const v = await verificarPublico(cert.codigoVerificacao);
  const docsVia = await db.query.documentos.findMany({ where: and(eq(schema.documentos.tipo, "CERTIFICADO_ASSINADO"), eq(schema.documentos.serieId, cert.id)) });
  checar("Validada; as duas vias ficam preservadas como versões", v?.c.assinaturaSituacao === "VALIDADO" && docsVia.length === 2 && docsVia.some((d) => d.id === via.id && d.status === "REJEITADO") && docsVia.some((d) => d.id === via2.id && d.status === "CONFERIDO"));
  checar("Verificação pública mostra o certificado vencido", !!v?.c.validoAte && v.c.validoAte < new Date());
  checar("Via assinada: gestor não abre, a equipe abre", !(await podeAbrirDocumento(gestor, via2.id)).ok && (await podeAbrirDocumento(rt, via2.id)).ok);

  console.log("\n— 7. Liderança: aptidão, quadro da obra e renovação");
  await db.update(schema.matriculas).set({ status: "VENCIDO" }).where(eq(schema.matriculas.id, mat.id));
  const apt = await aptidaoPorAtividade(col.id);
  const acesso = apt.find((g) => g.atividade === "Acesso à obra");
  checar("Aptidão por atividade aponta vencido e o que falta", acesso?.situacao === "VENCIDO" && acesso.faltam.some((f) => f.requisito.startsWith("NR18-BAS")));
  const q = await quadroAuditoriaObra(obraA.id);
  const linha = q.linhas.find((l) => l.colaborador.id === col.id);
  checar("Quadro de auditoria da obra A traz o funcionário alocado × matriz", !!linha && q.cursos.some((k) => k.codigo === "NR18-BAS") && linha.situacao === "VENCIDO");
  checar("Encarregado da obra B não acessa o quadro da obra A", !(await atorVeObra(gestor2, obraA.id)) && (await atorVeObra(gestor, obraA.id)));
  if (api) {
    const segredo = new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
    const ck = `palla_sessao=${await new SignJWT({ sub: gestor2.id }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(segredo)}`;
    const r = await fetch(`${BASE}/api/auditoria-obra/${obraA.id}?formato=csv`, { headers: { cookie: ck }, redirect: "manual" });
    checar("API: exportação do quadro negada ao encarregado de outra obra", r.status === 403, String(r.status));
  }
  const nova = await renovarTreinamento(sst, mat.id);
  const ms = await db.query.matriculas.findMany({ where: and(eq(schema.matriculas.colaboradorId, col.id), eq(schema.matriculas.cursoId, nr18.id)) });
  checar("Renovação abre matrícula nova e mantém a antiga e o certificado", nova.status === "MATRICULADO" && ms.length === 2 && !!(await db.query.certificados.findFirst({ where: eq(schema.certificados.id, cert.id) })));
  checar("Renovar de novo não duplica", (await renovarTreinamento(sst, mat.id)).id === nova.id);

  await limpar();
  const falhas = resultados.filter((r) => !r.ok).length;
  console.log(`\n${resultados.length - falhas}/${resultados.length} verificações ok${falhas ? ` — ${falhas} FALHA(S)` : ""}`);
  await encerrarDb();
  process.exit(falhas ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await limpar().catch(() => null); await encerrarDb(); process.exit(1); });
