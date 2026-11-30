"use server";
import { redirect } from "next/navigation";
import type { Estado } from "@/components/formulario";
import { dataOuNull, executar, txt } from "@/lib/acao";
import { fmtData, fmtDataHora } from "@/lib/formato";
import { exigirEquipe } from "@/lib/sessao";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import {
  agendarExame, cancelarAdmissao, conferirDocumentoAdmissao, contratar, criarAdmissao, emitirLink, enviarDocumentoAdmissao,
  linkAtivo, registrarAso, revogarLink,
} from "@/lib/servicos/admissoes";
import { confirmarEnvio, prepararMensagem, salvarModelo } from "@/lib/servicos/mensagens";
import type { Ator } from "@/lib/permissoes";

const BASE = "/admin/admissoes";
const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

async function dadosMensagem(admissaoId: string) {
  const a = await db.query.admissoes.findFirst({ where: eq(schema.admissoes.id, admissaoId), with: { pessoa: true, funcao: true } });
  if (!a) throw new Error("Admissão não encontrada.");
  return a;
}

async function mensagemLink(ator: Ator, admissaoId: string, url: string, expiraEm: Date) {
  const a = await dadosMensagem(admissaoId);
  await prepararMensagem(ator, {
    modelo: "ADMISSAO_LINK", contextoTipo: "ADMISSAO", contextoId: admissaoId, telefone: a.pessoa.telefone, nome: a.pessoa.nome,
    vars: { funcao: a.funcao.nome, link: url, prazo: fmtData(expiraEm) },
  });
}

export async function novaAdmissaoAcao(_: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("admissao.gerir");
  let id = "";
  const r = await executar(async () => {
    const res = await criarAdmissao(a, {
      candidaturaId: txt(f, "candidaturaId") || null, nome: txt(f, "nome"), cpf: txt(f, "cpf"), telefone: txt(f, "telefone"), email: txt(f, "email"),
      funcaoId: txt(f, "funcaoId") || null, obraId: txt(f, "obraId") || null, empresaId: txt(f, "empresaId") || null,
      tipoContratacao: txt(f, "tipoContratacao"), validadeDias: Number(txt(f, "validadeDias")) || undefined,
    });
    id = res.admissao.id;
    if (res.url) {
      const l = await linkAtivo(id);
      await mensagemLink(a, id, res.url, l!.expiraEm).catch(() => null); // sem telefone válido: o RH corrige e reenvia
    }
  });
  if (r?.erro) return r;
  redirect(`${BASE}/${id}`);
}

export async function reemitirLinkAcao(admissaoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("admissao.gerir");
  return executar(async () => {
    const { url, link } = await emitirLink(a, admissaoId, Number(txt(f, "validadeDias")) || undefined);
    await mensagemLink(a, admissaoId, url, link.expiraEm);
    return "Link novo gerado (o anterior foi cancelado). Abra o WhatsApp abaixo para enviar.";
  }, [BASE]);
}

export async function revogarLinkAcao(linkId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("admissao.gerir");
  return executar(async () => { await revogarLink(a, linkId, txt(f, "motivo")); return "Link cancelado. Quem tentar abrir verá a orientação para falar com o RH."; }, [BASE]);
}

export async function conferirAcao(documentoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("admissao.gerir");
  const aprovado = txt(f, "decisao") === "aprovar";
  return executar(async () => {
    const { admissaoId } = await conferirDocumentoAdmissao(a, documentoId, aprovado, txt(f, "motivo"));
    if (aprovado) return "Documento aprovado.";
    const ad = await dadosMensagem(admissaoId);
    let l = await linkAtivo(admissaoId);
    if (!l) { const n = await emitirLink(a, admissaoId); l = { url: n.url, expiraEm: n.link.expiraEm }; }
    await prepararMensagem(a, {
      modelo: "ADMISSAO_CORRECAO", contextoTipo: "ADMISSAO", contextoId: admissaoId, telefone: ad.pessoa.telefone, nome: ad.pessoa.nome,
      vars: { funcao: ad.funcao.nome, link: l.url, prazo: fmtData(l.expiraEm) },
    }).catch(() => null);
    return "Correção solicitada. A mensagem para o candidato está pronta abaixo.";
  }, [BASE]);
}

export async function enviarPelaEquipeAcao(admissaoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("admissao.gerir");
  return executar(async () => {
    const arquivos = f.getAll("arquivo").filter((x): x is File => x instanceof File && x.size > 0);
    if (!arquivos.length) throw new Error("Escolha o arquivo.");
    const partes = await Promise.all(arquivos.map(async (x) => ({ tipo: x.type, bytes: Buffer.from(await x.arrayBuffer()) })));
    await enviarDocumentoAdmissao({ tipo: "EQUIPE", ator: a, admissaoId }, txt(f, "itemId"), partes, arquivos.map((x) => x.name).join(", "));
    return "Documento registrado e aprovado.";
  }, [BASE]);
}

export async function agendarExameAcao(admissaoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("admissao.gerir");
  return executar(async () => {
    const dataHora = new Date(`${txt(f, "data")}T${txt(f, "hora") || "08:00"}:00-03:00`);
    const e = await agendarExame(a, admissaoId, { clinica: txt(f, "clinica"), endereco: txt(f, "endereco"), dataHora });
    const ad = await dadosMensagem(admissaoId);
    await prepararMensagem(a, {
      modelo: "ADMISSAO_EXAME", contextoTipo: "ADMISSAO", contextoId: admissaoId, telefone: ad.pessoa.telefone, nome: ad.pessoa.nome,
      vars: { data: fmtDataHora(e.dataHora), clinica: e.clinica, endereco: e.endereco ?? "endereço com o RH" },
    }).catch(() => null);
    return "Exame agendado. A mensagem para o candidato está pronta abaixo.";
  }, [BASE]);
}

export async function registrarAsoAcao(exameId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe();
  return executar(async () => {
    const arq = f.get("arquivo");
    const arquivo = arq instanceof File && arq.size > 0 ? { tipo: arq.type, bytes: Buffer.from(await arq.arrayBuffer()) } : null;
    await registrarAso(a, exameId, {
      resultado: txt(f, "resultado") as "APTO" | "INAPTO", emitidoEm: dataOuNull(f, "emitidoEm") ?? new Date(NaN), proximoExame: dataOuNull(f, "proximoExame"), arquivo,
    });
    return "ASO registrado.";
  }, [BASE]);
}

export async function contratarAcao(admissaoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("admissao.gerir");
  return executar(async () => {
    const r = await contratar(a, admissaoId, {
      dataRegistro: dataOuNull(f, "dataRegistro") ?? new Date(NaN), matriculaRh: txt(f, "matriculaRh"), funcaoId: txt(f, "funcaoId"), obraId: txt(f, "obraId"), liderId: txt(f, "liderId") || null,
    });
    if (!r.novo) return "Esta admissão já estava concluída — nada foi duplicado.";
    const ad = await dadosMensagem(admissaoId);
    await prepararMensagem(a, {
      modelo: "ADMISSAO_CONTRATADO", contextoTipo: "ADMISSAO", contextoId: admissaoId, telefone: ad.pessoa.telefone, nome: ad.pessoa.nome,
      vars: { funcao: ad.funcao.nome, link: `${appUrl()}/login` },
    }).catch(() => null);
    return `Contratação registrada. ${r.cursos} curso(s) da matriz entraram no cronograma do funcionário.`;
  }, [BASE, "/admin/colaboradores"]);
}

export async function cancelarAcao(admissaoId: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("admissao.gerir");
  return executar(async () => { await cancelarAdmissao(a, admissaoId, txt(f, "motivo")); return "Admissão cancelada e links revogados."; }, [BASE]);
}

export async function confirmarMensagemAcao(id: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe();
  return executar(async () => { await confirmarEnvio(a, id); return "Envio confirmado."; }, [BASE, "/admin/selecao", "/admin/colaboradores", "/admin/turmas"]);
}

export async function mensagemCandidatoAcao(candidaturaId: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe("selecao.decidir");
  return executar(async () => {
    const c = await db.query.candidaturas.findFirst({ where: eq(schema.candidaturas.id, candidaturaId), with: { pessoa: true, funcao: true } });
    if (!c) throw new Error("Candidatura não encontrada.");
    await prepararMensagem(a, { modelo: "SELECAO_CONTATO", contextoTipo: "CANDIDATURA", contextoId: c.id, telefone: c.pessoa.telefone, nome: c.pessoa.nome, vars: { funcao: c.funcao?.nome ?? "a vaga" } });
    return "Mensagem pronta. Toque em Abrir no WhatsApp.";
  }, ["/admin/selecao"]);
}

export async function salvarModeloAcao(id: string, _: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("mensagem.editar");
  return executar(async () => { await salvarModelo(a, id, { titulo: txt(f, "titulo"), texto: String(f.get("texto") ?? ""), ativo: f.get("ativo") === "on" }); return "Modelo salvo."; }, ["/admin/mensagens"]);
}
