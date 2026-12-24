"use server";
import { redirect } from "next/navigation";
import type { Estado } from "@/components/formulario";
import { dataOuNull, executar, txt } from "@/lib/acao";
import { exigirEquipe } from "@/lib/sessao";
import { montarParametros } from "@/lib/emissao-parametros";
import { certificadosParaCarta, emitirLivre, type DocLote } from "@/lib/servicos/emissao-livre";

export async function emitirLivreAcao(_: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe("certificado.emitir_livre");
  let destino = "";
  const r = await executar(async () => {
    const colaboradorId = txt(f, "colaboradorId");
    if (!colaboradorId) throw new Error("Selecione o colaborador.");
    const cursoIds = f.getAll("cursoIds").map(String).filter(Boolean);
    const docs = f.getAll("docs").map(String) as DocLote[];
    if (!cursoIds.length) throw new Error("Selecione pelo menos um curso.");
    if (!docs.length) throw new Error("Escolha pelo menos um documento.");
    const instrutorId = txt(f, "instrutorId") || null;
    if (docs.includes("proficiencia") && !instrutorId) throw new Error("Escolha o instrutor para gerar o certificado de proficiência.");
    const querCert = docs.includes("certificado");
    const dataInicio = dataOuNull(f, "dataInicio");
    const dataConclusao = dataOuNull(f, "dataConclusao") ?? dataInicio;
    if (querCert && (!dataInicio || !dataConclusao)) throw new Error("Informe as datas de realização.");
    const notaTxt = txt(f, "nota").replace(",", ".");
    const local = txt(f, "local");
    const arqs = f.getAll("comprovante").filter((x): x is File => x instanceof File && x.size > 0);
    const comprovante = querCert
      ? { tipo: txt(f, "comprovanteTipo"), partes: await Promise.all(arqs.map(async (x) => ({ tipo: x.type, bytes: Buffer.from(await x.arrayBuffer()) }))) }
      : null;
    // sem emissão nova, a carta só sai com certificado já existente (com emissão, os novos passam a valer)
    if (docs.includes("anuencia") && !querCert) await certificadosParaCarta(colaboradorId, cursoIds);
    const certificadoIds = await emitirLivre(a, {
      colaboradorId, cursoIds, instrutorId, dataInicio: dataInicio ?? new Date(), dataConclusao: dataConclusao ?? new Date(),
      local, nota: notaTxt ? Number(notaTxt) : null, emitirCertificados: querCert,
      modalidade: txt(f, "modalidade"), comprovante,
      cargas: Object.fromEntries(cursoIds.map((id) => [id, Number(txt(f, `carga_${id}`).replace(",", ".") || NaN)])),
    });
    destino = `/admin/emissao/pronto?${montarParametros({
      colaboradorId, cursoIds, certificadoIds, instrutorId, docs, destinatario: txt(f, "destinatario"), obra: txt(f, "obra"),
      dataInicio, dataConclusao, local,
    })}`;
  }, ["/admin/certificados"]);
  if (destino) redirect(destino);
  return r;
}
