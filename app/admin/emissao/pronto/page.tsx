import Link from "next/link";
import { inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Aviso, Cartao, LinkBotao, Tabela, TituloPagina } from "@/components/ui";
import { exigirEquipe } from "@/lib/sessao";
import { fmtData } from "@/lib/formato";
import { lerParametros, montarParametros } from "@/lib/emissao-parametros";
import { COMPROVANTES, DOCUMENTOS_LOTE, instrutor } from "@/lib/servicos/emissao-livre";

export const metadata = { title: "Documentos prontos" };

export default async function Pronto({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await exigirEquipe("certificado.emitir_livre");
  const q = new URLSearchParams(Object.entries(await searchParams).filter((e): e is [string, string] => !!e[1]));
  const p = lerParametros(q);
  const col = p.colaboradorId ? await db.query.colaboradores.findFirst({ where: (c, { eq }) => eq(c.id, p.colaboradorId) }) : null;
  const certs = p.certificadoIds.length
    ? await db.query.certificados.findMany({ where: inArray(schema.certificados.id, p.certificadoIds) })
    : [];
  const inst = await instrutor(p.instrutorId);
  const base = montarParametros(p);
  const arquivo = `documentos-${(col?.nome ?? "colaborador").split(/\s+/).slice(0, 2).join("-")}`;
  const so = (docs: string[]) => `/api/emissao/pdf?${montarParametros({ ...p, docs: docs as typeof p.docs })}&arquivo=${encodeURIComponent(arquivo)}`;

  return (
    <>
      <Link href="/admin/emissao" className="text-sm font-medium text-palla-azul">← Nova emissão</Link>
      <div className="mt-2"><TituloPagina titulo="Documentos prontos" subtitulo={col ? `${col.nome}${inst ? ` · instrutor ${inst.nome}` : ""}` : undefined} /></div>
      {certs.length > 0 && <div className="mb-5"><Aviso tom="sucesso">{certs.length === 1 ? "1 certificado emitido." : `${certs.length} certificados emitidos.`} Depois de assinados, anexe a via assinada em Certificados.</Aviso></div>}

      <Cartao titulo="Imprimir">
        <div className="flex flex-wrap gap-3">
          <a href={`/api/emissao/pdf?${base}&arquivo=${encodeURIComponent(arquivo)}`} target="_blank" className="inline-flex min-h-10 items-center rounded-lg bg-palla-azul px-4 py-2 text-sm font-semibold text-white hover:bg-palla-azul-escuro">
            Abrir PDF completo
          </a>
          {p.docs.length > 1 && p.docs.map((d) => (
            <a key={d} href={so([d])} target="_blank" className="inline-flex min-h-10 items-center rounded-lg bg-white px-4 py-2 text-sm font-semibold text-palla-azul-escuro ring-1 ring-inset ring-linha hover:bg-slate-50">
              Só {DOCUMENTOS_LOTE[d].toLowerCase()}
            </a>
          ))}
        </div>
        <p className="mt-3 text-xs text-tinta-suave">O PDF completo traz, por curso, o certificado e a avaliação; no fim, a carta de anuência e a proficiência do instrutor.</p>
      </Cartao>

      {certs.length > 0 && (
        <Cartao titulo="Certificados emitidos" className="mt-5">
          <Tabela cabecalho={["Número", "Curso", "Período", "Validade", "Comprovante", "Verificação"]}>
            {certs.map((c) => (
              <tr key={c.id}>
                <td className="px-5 py-2.5"><a href={`/api/certificados/${c.id}/pdf`} target="_blank" className="font-mono text-xs font-semibold text-palla-azul hover:underline">{c.numero}</a></td>
                <td className="px-5 text-sm">{c.dadosSnapshot.cursoCodigo} · {c.dadosSnapshot.cursoTitulo}</td>
                <td className="px-5 text-xs">{fmtData(c.dataInicio)} a {fmtData(c.dataConclusao)}</td>
                <td className="px-5 text-xs">{c.validoAte ? fmtData(c.validoAte) : "—"}</td>
                <td className="px-5 text-xs">{c.dadosSnapshot.registroTreinamento ? <a href={`/api/documentos/${c.dadosSnapshot.registroTreinamento.comprovanteDocumentoId}`} target="_blank" className="font-semibold text-palla-azul hover:underline">{COMPROVANTES[c.dadosSnapshot.registroTreinamento.comprovanteTipo]}</a> : "—"}</td>
                <td className="px-5 font-mono text-xs"><Link href={`/verificar/${c.codigoVerificacao}`} target="_blank" className="text-palla-azul hover:underline">{c.codigoVerificacao}</Link></td>
              </tr>
            ))}
          </Tabela>
        </Cartao>
      )}
      <div className="mt-5 flex gap-3">
        <LinkBotao href="/admin/emissao">Emitir para outro colaborador</LinkBotao>
        <LinkBotao href="/admin/certificados" variante="secundario">Ver todos os certificados</LinkBotao>
      </div>
    </>
  );
}
