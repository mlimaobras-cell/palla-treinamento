// ETAPA 5 — Teste final de ponta a ponta (item 9 da especificação), com dados FICTÍCIOS:
// candidato → seleção → admissão → contratação → cronograma → treinamento com prática → certificado →
// PDF assinado validado → consulta pelo encarregado da obra → verificação pública pelo QR,
// e os casos negativos: link vencido ou revogado, candidato abrindo outro cadastro, líder abrindo outra obra,
// sobreposição de horários, prática pendente, contratação repetida, renovação documental e revisão de PGR.
// Uso: npm run test:final   (com o servidor local em BASE_URL, testa também a verificação pública e o 403 pela API)
import "../db/carregar-env";
import bcrypt from "bcryptjs";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { SignJWT } from "jose";
import { PDFDocument } from "pdf-lib";
import { db, encerrarDb, schema } from "../db";
import type { Ator, Perfil } from "../lib/permissoes";
import { podeAbrirDocumento } from "../lib/servicos/admissao";
import {
  aceitarAviso, agendarExame, checklistAdmissao, conferirDocumentoAdmissao, contratar, criarAdmissao, emitirLink,
  enviarDocumentoAdmissao, registrarAso, revogarLink, validarToken,
} from "../lib/servicos/admissoes";
import { aptidaoPorAtividade, quadroAuditoriaObra } from "../lib/servicos/aptidao";
import { anexarViaAssinada, aprovarEEmitir, checklistEmissao, conferirViaAssinada, verificarPublico } from "../lib/servicos/certificacao";
import { aprovarRevisao, categorias, criarDocumentoCentral, novaRevisao, podeVerDocumentoCentral, serieCentral } from "../lib/servicos/central";
import { cronogramaDoColaborador, reagendar, renovarTreinamento } from "../lib/servicos/cronograma";
import { atorVeObra } from "../lib/servicos/escopo";
import { registrarPratica } from "../lib/servicos/praticas";
import { cadastrarCandidato, candidaturaDoCandidato, decidirCandidatura, salvarCandidatura, versaoPublicadaDaFuncao } from "../lib/servicos/selecao";
import { anexarListaAssinada, criarTurma, incluirParticipante, registrarPresencas } from "../lib/servicos/turmas";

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
const atorDe = (u: typeof schema.usuarios.$inferSelect): Ator => ({ id: u.id, nome: u.nome, perfil: u.perfil as Perfil, colaboradorId: u.colaboradorId, pessoaId: u.pessoaId });
async function ator(email: string) { const u = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, email) }); if (!u) throw new Error(`Rode o seed antes: ${email}`); return atorDe(u); }
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAeACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDmaKKK8g/RAooooAKKKKACiiigAooooAKKKKAP/9k=", "base64");
async function pdfFicticio() { const d = await PDFDocument.create(); d.addPage(); return Buffer.from(await d.save()); }
const daqui = (d: number) => new Date(Date.now() + d * 864e5);
const PESSOA = "E2E TESTE";

async function limpar() {
  const pessoas = await db.query.pessoas.findMany({ where: like(schema.pessoas.nome, `${PESSOA}%`) });
  const pids = pessoas.map((p) => p.id);
  const colabs = await db.query.colaboradores.findMany({ where: like(schema.colaboradores.nome, `${PESSOA}%`) });
  const cids = colabs.map((c) => c.id);
  const turmas = await db.query.turmas.findMany({ where: like(schema.turmas.local, "TESTE E5%") });
  if (turmas.length) await db.delete(schema.turmas).where(inArray(schema.turmas.id, turmas.map((t) => t.id)));
  const adms = pids.length ? await db.query.admissoes.findMany({ where: inArray(schema.admissoes.pessoaId, pids) }) : [];
  const aids = adms.map((a) => a.id);
  const cands = pids.length ? await db.query.candidaturas.findMany({ where: inArray(schema.candidaturas.pessoaId, pids) }) : [];
  const ctx = [...aids, ...cands.map((c) => c.id)];
  if (ctx.length) await db.delete(schema.mensagens).where(inArray(schema.mensagens.contextoId, ctx));
  if (aids.length) {
    await db.delete(schema.documentos).where(inArray(schema.documentos.admissaoId, aids));
    await db.delete(schema.admissaoEventos).where(inArray(schema.admissaoEventos.admissaoId, aids));
    await db.delete(schema.examesAdmissionais).where(inArray(schema.examesAdmissionais.admissaoId, aids));
    await db.delete(schema.admissaoLinks).where(inArray(schema.admissaoLinks.admissaoId, aids));
    await db.update(schema.admissoes).set({ colaboradorId: null }).where(inArray(schema.admissoes.id, aids));
  }
  if (cids.length) {
    const mats = await db.query.matriculas.findMany({ where: inArray(schema.matriculas.colaboradorId, cids) });
    await db.delete(schema.documentos).where(inArray(schema.documentos.colaboradorId, cids));
    if (mats.length) await db.delete(schema.certificados).where(inArray(schema.certificados.matriculaId, mats.map((m) => m.id)));
    await db.delete(schema.matriculas).where(inArray(schema.matriculas.colaboradorId, cids));
    await db.delete(schema.alocacoes).where(inArray(schema.alocacoes.colaboradorId, cids));
  }
  if (pids.length) await db.delete(schema.usuarios).where(inArray(schema.usuarios.pessoaId, pids));
  if (cids.length) await db.delete(schema.colaboradores).where(inArray(schema.colaboradores.id, cids));
  if (aids.length) await db.delete(schema.admissoes).where(inArray(schema.admissoes.id, aids));
  if (cands.length) {
    await db.delete(schema.candidaturaEventos).where(inArray(schema.candidaturaEventos.candidaturaId, cands.map((c) => c.id)));
    await db.delete(schema.candidaturas).where(inArray(schema.candidaturas.id, cands.map((c) => c.id)));
  }
  if (pids.length) await db.delete(schema.pessoas).where(inArray(schema.pessoas.id, pids));
  await db.delete(schema.documentos).where(and(eq(schema.documentos.tipo, "CENTRAL"), like(schema.documentos.titulo, "TESTE E5%")));
  await db.delete(schema.alertas).where(like(schema.alertas.titulo, "%TESTE E5%"));
  const obras = await db.query.obras.findMany({ where: like(schema.obras.codigo, "E5-%") });
  if (obras.length) {
    const oids = obras.map((o) => o.id);
    await db.delete(schema.matrizFuncao).where(inArray(schema.matrizFuncao.obraId, oids));
    await db.delete(schema.alocacoes).where(inArray(schema.alocacoes.obraId, oids));
    await db.delete(schema.obras).where(inArray(schema.obras.id, oids));
  }
  await db.delete(schema.usuarios).where(eq(schema.usuarios.email, "gestor2.e5@palla.teste"));
}

async function main() {
  await limpar();
  const [admin, rh, sst, rt, instrutor, gestor] = await Promise.all(["admin", "rh", "sst", "rt", "instrutor", "gestor"].map((p) => ator(`${p}@palla.teste`)));
  const [u2] = await db.insert(schema.usuarios).values({ nome: "Encarregado da obra B (TESTE)", email: "gestor2.e5@palla.teste", senhaHash: await bcrypt.hash("x-teste-123", 4), perfil: "GESTOR_OBRA" }).returning();
  const gestor2 = atorDe(u2);
  const soldador = (await db.query.funcoes.findFirst({ where: eq(schema.funcoes.codigo, "SOLDADOR") }))!;
  const nr35 = (await db.query.cursos.findFirst({ where: eq(schema.cursos.codigo, "NR35-ALT") }))!;
  const empresa = (await db.query.empresas.findFirst())!;
  const [obraA] = await db.insert(schema.obras).values({ codigo: "E5-A", nome: "Obra A (fictícia)", cidade: "Porto Alegre", uf: "RS", gestorId: gestor.id }).returning();
  const [obraB] = await db.insert(schema.obras).values({ codigo: "E5-B", nome: "Obra B (fictícia)", gestorId: gestor2.id }).returning();
  // Na obra A, a NR-35 é obrigatória para o soldador (obra + função)
  await db.insert(schema.matrizFuncao).values({ funcaoId: soldador.id, obraId: obraA.id, cursoId: nr35.id, classificacao: "OBRIGATORIO", observacao: "TESTE E5" });
  const api = await fetch(`${BASE}/login`, { redirect: "manual" }).then(() => true, () => false);
  const segredo = new TextEncoder().encode(process.env.SESSION_SECRET ?? "");
  const cookie = async (id: string) => `palla_sessao=${await new SignJWT({ sub: id }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(segredo)}`;

  console.log("\n— 1. Candidato fictício se cadastra e envia a candidatura");
  const cpf = cpfFicticio();
  const cand = await cadastrarCandidato({ nome: `${PESSOA} SOLDADOR`, cpf, telefone: "51999990001", senha: "senha-e2e-1", confirma: "senha-e2e-1", aceite: true });
  const atorCand = atorDe(cand.usuario);
  await salvarCandidatura(atorCand, cand.cand.id, { funcaoId: soldador.id }, {}, false);
  const vid = (await candidaturaDoCandidato(atorCand, cand.cand.id)).questionarioVersaoId;
  const v = (await versaoPublicadaDaFuncao(soldador.id))!;
  checar("Rascunho fica na versão publicada do questionário", vid === v.id, `v${v.numero}`);
  const respostas: Record<string, string | string[]> = {};
  for (const p of v.perguntas) respostas[p.id] = p.tipo === "TEXTO" ? "Soldagem MIG em estrutura metálica (fictício)" : p.tipo === "MULTIPLA" ? [p.opcoes[0].id] : p.opcoes[0].id;
  const env = await salvarCandidatura(atorCand, cand.cand.id, { funcaoId: soldador.id, cidade: "Porto Alegre", uf: "RS", experiencia: "4 anos", disponibilidade: "imediata" }, respostas, true);
  checar("Candidatura enviada com o questionário publicado", env.enviada, `v${v.numero}`);
  const outro = await cadastrarCandidato({ nome: `${PESSOA} OUTRO CANDIDATO`, cpf: cpfFicticio(), telefone: "51999990002", senha: "senha-e2e-2", confirma: "senha-e2e-2", aceite: true });
  await negado("Negativo: outro candidato não abre este cadastro", () => candidaturaDoCandidato(atorDe(outro.usuario), cand.cand.id));

  console.log("\n— 2. Seleção pelo RH");
  await negado("Negativo: aprovar sem motivo", () => decidirCandidatura(rh, cand.cand.id, "APROVADA", ""));
  await decidirCandidatura(rh, cand.cand.id, "EM_AVALIACAO", "");
  await decidirCandidatura(rh, cand.cand.id, "APROVADA", "Teste prático de soldagem ok (fictício)");
  checar("Candidatura aprovada com histórico", (await db.query.candidaturaEventos.findMany({ where: eq(schema.candidaturaEventos.candidaturaId, cand.cand.id) })).some((e) => e.para === "APROVADA" && !!e.motivo));

  console.log("\n— 3. Admissão pelo link individual");
  const r = await criarAdmissao(rh, { candidaturaId: cand.cand.id, obraId: obraA.id, tipoContratacao: "EXPERIENCIA", validadeDias: 7 });
  const adm = r.admissao;
  const token1 = r.url!.split("/").pop()!;
  const link1 = (await db.query.admissaoLinks.findFirst({ where: eq(schema.admissaoLinks.admissaoId, adm.id) }))!;
  await db.update(schema.admissaoLinks).set({ expiraEm: new Date(Date.now() - 60_000) }).where(eq(schema.admissaoLinks.id, link1.id));
  const venc = await validarToken(token1);
  checar("Negativo: link vencido é recusado", !venc.ok && venc.motivo === "VENCIDO");
  await db.update(schema.admissaoLinks).set({ expiraEm: daqui(1) }).where(eq(schema.admissaoLinks.id, link1.id));
  await revogarLink(rh, link1.id, "Telefone errado (teste)");
  const rev = await validarToken(token1);
  checar("Negativo: link revogado é recusado", !rev.ok && rev.motivo === "REVOGADO");
  const novo = await emitirLink(rh, adm.id, 5);
  checar("Novo link funciona", (await validarToken(novo.token)).ok);
  await aceitarAviso(adm.id);
  const c0 = await checklistAdmissao(adm.id);
  const obrig = c0.linhas.filter((l) => l.item.obrigatorio);
  const pdf = await pdfFicticio();
  for (const l of obrig) await enviarDocumentoAdmissao({ tipo: "LINK", admissaoId: adm.id }, l.item.id, [{ tipo: "application/pdf", bytes: pdf }], "doc.pdf");
  const c1 = await checklistAdmissao(adm.id);
  for (const l of c1.linhas.filter((x) => x.situacao === "RECEBIDO")) await conferirDocumentoAdmissao(rh, l.atual!.id, true);
  checar("Documentos obrigatórios enviados e aprovados pelo RH", (await checklistAdmissao(adm.id)).aprovados === obrig.length, `${obrig.length} itens`);
  const ex = await agendarExame(rh, adm.id, { clinica: "Clínica Fictícia", endereco: "Rua Teste, 1", dataHora: daqui(1) });
  await registrarAso(sst, ex.id, { resultado: "APTO", emitidoEm: new Date(), arquivo: { tipo: "image/jpeg", bytes: JPEG } });
  checar("ASO apto registrado pelo SST", (await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, adm.id) }))?.status === "APTO");

  console.log("\n— 4. Contratação (repetida não duplica) e cronograma");
  const dados = { dataRegistro: new Date(), matriculaRh: "E5-0001", funcaoId: soldador.id, obraId: obraA.id };
  const [k1, k2] = await Promise.all([contratar(rh, adm.id, dados), contratar(rh, adm.id, dados)]);
  const k3 = await contratar(rh, adm.id, dados);
  const colabId = k1.colaboradorId;
  const pessoa = (await db.query.pessoas.findFirst({ where: eq(schema.pessoas.id, adm.pessoaId) }))!;
  const vinculos = await db.query.colaboradores.findMany({ where: eq(schema.colaboradores.cpfHash, pessoa.cpfHash!) });
  checar("Negativo: contratação repetida gera um único funcionário", k1.colaboradorId === k2.colaboradorId && k2.colaboradorId === k3.colaboradorId && vinculos.length === 1 && [k1, k2, k3].filter((x) => x.novo).length === 1);
  await db.update(schema.colaboradores).set({ nome: `${PESSOA} SOLDADOR`, dadoFicticio: true }).where(eq(schema.colaboradores.id, colabId));
  checar("Link de admissão deixa de valer após a contratação", !(await validarToken(novo.token)).ok);
  let cr = await cronogramaDoColaborador(colabId);
  const comData = cr.linhas.filter((l) => l.m.previstoInicio);
  checar("Cronograma gerado sem sobreposição, com a NR-35 da obra", comData.length > 1 && cr.sobreposicoes.length === 0 && cr.linhas.some((l) => l.curso.codigo === "NR35-ALT"), `${cr.linhas.length} treinamentos`);
  const l35 = cr.linhas.find((l) => l.curso.codigo === "NR35-ALT")!;
  const outroCurso = comData.find((l) => l.m.id !== l35.m.id)!;
  await negado("Negativo: reagendar por cima de outro treinamento (sobreposição)", () => reagendar(rh, l35.m.id, outroCurso.m.previstoInicio!, outroCurso.m.previstoFim!, "teste de choque"));

  console.log("\n— 5. Treinamento presencial com turma e prática");
  const ini = new Date(daqui(60).toISOString().slice(0, 10) + "T11:00:00.000Z"), fim = new Date(ini.getTime() + 9 * 3600_000);
  const turma = await criarTurma(sst, { cursoId: nr35.id, inicio: ini, fim, local: "TESTE E5 centro de treinamento", instrutorId: instrutor.id, vagas: 10 });
  await incluirParticipante(sst, turma.id, l35.m.id);
  await registrarPresencas(instrutor, turma.id, [{ matriculaId: l35.m.id, presenca: "PRESENTE", nota: 85 }], new Date(fim.getTime() + 1800_000));
  await anexarListaAssinada(instrutor, turma.id, [{ tipo: "image/jpeg", bytes: JPEG }]);
  checar("Presença, nota e lista assinada registradas", (await db.query.participacoes.findFirst({ where: eq(schema.participacoes.turmaId, turma.id) }))?.presenca === "PRESENTE");
  await negado("Negativo: prática pendente bloqueia o certificado", () => aprovarEEmitir(rt, l35.m.id, "Porto Alegre/RS"));
  await registrarPratica(instrutor, { matriculaId: l35.m.id, data: new Date(), local: "TESTE E5 torre de treinamento", conteudo: "Teoria e prática de trabalho em altura (fictício)", duracaoMin: 480, notaAvaliacao: 85, resultado: "APTO" });
  const ck = await checklistEmissao(l35.m.id);
  checar("Checklist de emissão completo", ck.every((i) => i.ok), ck.filter((i) => !i.ok).map((i) => i.item).join("; "));

  console.log("\n— 6. Certificado, via assinada e verificação pública");
  await negado("Negativo: instrutor não aprova a emissão", () => aprovarEEmitir(instrutor, l35.m.id, "Porto Alegre/RS"));
  const cert = await aprovarEEmitir(rt, l35.m.id, "Porto Alegre/RS — presencial");
  checar("Certificado emitido com número da série e código de verificação", /^PALLA-\d{4}-\d{6}$/.test(cert.numero) && !!cert.codigoVerificacao, cert.numero);
  checar("Começa aguardando a via assinada", cert.assinaturaSituacao === "AGUARDANDO_ASSINATURA");
  const via = await anexarViaAssinada(sst, cert.id, [{ tipo: "application/pdf", bytes: pdf }]);
  await negado("Negativo: quem anexou não confere a própria via", () => conferirViaAssinada(sst, cert.id, true));
  await conferirViaAssinada(rt, cert.id, true);
  const pub = await verificarPublico(cert.codigoVerificacao.toLowerCase());
  checar("PDF assinado validado; verificação pública encontra o certificado", pub?.c.assinaturaSituacao === "VALIDADO" && pub.c.status === "VALIDO");
  checar("Negativo: código inexistente não encontra nada", (await verificarPublico("XXXXXXXXXX")) === null);
  if (api) {
    const html = await (await fetch(`${BASE}/verificar/${cert.codigoVerificacao}`)).text();
    checar("Página pública /verificar (destino do QR) mostra o número, sem CPF completo", html.includes(cert.numero) && !html.includes(cpf), "");
  } else console.log(`(Página pública não testada: servidor fora do ar em ${BASE})`);

  console.log("\n— 7. Consulta pelo encarregado da obra");
  checar("Encarregado da obra A vê a obra; o da obra B não", (await atorVeObra(gestor, obraA.id)) && !(await atorVeObra(gestor2, obraA.id)));
  const q = await quadroAuditoriaObra(obraA.id);
  const linha = q.linhas.find((l) => l.colaborador.id === colabId);
  const iNr35 = q.cursos.findIndex((k) => k.codigo === "NR35-ALT");
  const cel = linha?.celulas[iNr35];
  checar("Quadro da obra mostra a NR-35 atendida com o certificado", cel?.situacao === "ATENDE" && cel.cert?.numero === cert.numero);
  checar("Encarregado não abre a via assinada (só a equipe)", !(await podeAbrirDocumento(gestor, via.id)).ok && (await podeAbrirDocumento(rt, via.id)).ok);
  const apt = await aptidaoPorAtividade(colabId);
  const altura = apt.find((g) => g.atividade.includes("altura"));
  checar("Aptidão: NR-35 atende; falta só a autorização por escrito para trabalho em altura", !!altura && altura.faltam.length === 1 && altura.faltam[0].requisito.startsWith("Autorização"), altura?.faltam.map((f) => f.requisito).join("; "));
  if (api) {
    const rB = await fetch(`${BASE}/api/auditoria-obra/${obraA.id}?formato=csv`, { headers: { cookie: await cookie(gestor2.id) }, redirect: "manual" });
    checar("Negativo: API nega o quadro da obra A ao encarregado da obra B (403)", rB.status === 403, String(rB.status));
  }

  console.log("\n— 8. Revisão de PGR e renovação documental");
  const pgr = (await categorias()).find((c) => c.codigo === "PGR")!;
  const d0 = await criarDocumentoCentral(sst, { categoriaId: pgr.id, escopo: "OBRA", obraId: obraA.id, empresaId: empresa.id, titulo: "TESTE E5 PGR Obra A", revisao: "00", emitidoEm: new Date(), validoAte: daqui(365) }, [{ tipo: "application/pdf", bytes: pdf }]);
  await aprovarRevisao(admin, d0.id);
  const d1 = await novaRevisao(sst, d0.serieId!, { titulo: "TESTE E5 PGR Obra A", revisao: "01", emitidoEm: new Date(), validoAte: daqui(730) }, [{ tipo: "application/pdf", bytes: pdf }]);
  checar("Durante a revisão, o encarregado continua vendo a revisão 00 vigente", (await podeVerDocumentoCentral(gestor, d0.id)).ok && !(await podeVerDocumentoCentral(gestor, d1.id)).ok);
  await negado("Negativo: quem enviou a revisão não a aprova", () => aprovarRevisao(sst, d1.id));
  await aprovarRevisao(admin, d1.id);
  const s = await serieCentral(admin, d0.serieId!);
  checar("Revisão 01 vigente e 00 obsoleta no histórico", s?.vigente?.id === d1.id && s.revisoes.find((x) => x.id === d0.id)?.situacaoRevisao === "OBSOLETO");
  checar("Negativo: encarregado da obra B não vê o PGR da obra A", !(await podeVerDocumentoCentral(gestor2, d1.id)).ok);
  await db.update(schema.matriculas).set({ status: "VENCIDO", validoAte: daqui(-1) }).where(eq(schema.matriculas.id, l35.m.id));
  const ren = await renovarTreinamento(sst, l35.m.id);
  const ren2 = await renovarTreinamento(sst, l35.m.id);
  const ms = await db.query.matriculas.findMany({ where: and(eq(schema.matriculas.colaboradorId, colabId), eq(schema.matriculas.cursoId, nr35.id)) });
  checar("Renovação abre nova matrícula, sem duplicar, e mantém o certificado anterior", ren.id === ren2.id && ms.length === 2 && !!(await verificarPublico(cert.codigoVerificacao)));
  cr = await cronogramaDoColaborador(colabId);
  checar("Funcionário segue com uma alocação vigente na obra A", (await db.query.alocacoes.findMany({ where: and(eq(schema.alocacoes.colaboradorId, colabId), isNull(schema.alocacoes.fim)) })).length === 1);

  await limpar();
  const falhas = resultados.filter((x) => !x.ok).length;
  console.log(`\n${resultados.length - falhas}/${resultados.length} verificações ok${falhas ? ` — ${falhas} FALHA(S)` : ""}`);
  await encerrarDb();
  process.exit(falhas ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await limpar().catch(() => null); await encerrarDb(); process.exit(1); });
