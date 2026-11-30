import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Aviso, Botao, Cartao, Selecao, Selo, TituloPagina, Vazio } from "@/components/ui";
import { fmtData, fmtDataHora } from "@/lib/formato";
import { exigirEquipe } from "@/lib/sessao";
import { quadroAuditoriaObra, ROTULO_SITUACAO } from "@/lib/servicos/aptidao";
import { atorVeObra, obrasVisiveis } from "@/lib/servicos/escopo";

export const metadata = { title: "Pronto para auditoria" };
export const dynamic = "force-dynamic";
const COR = { ATENDE: "verde", PENDENTE: "amarelo", VENCIDO: "vermelho" } as const;

export default async function AuditoriaObra({ searchParams }: { searchParams: Promise<{ obra?: string }> }) {
  const a = await exigirEquipe("painel.ver");
  const { obra } = await searchParams;
  const vis = await obrasVisiveis(a);
  const obras = (await db.query.obras.findMany({ orderBy: asc(schema.obras.nome) })).filter((o) => !vis || vis.includes(o.id));
  const sel = obra && (await atorVeObra(a, obra)) ? obra : obras[0]?.id;
  const q = sel ? await quadroAuditoriaObra(sel) : null;
  return (
    <>
      <TituloPagina titulo="Pronto para auditoria" subtitulo="Funcionários com alocação vigente na obra × treinamentos exigidos pela matriz (obrigatórios e internos), com acesso aos certificados." />
      <form className="mb-5 flex flex-wrap gap-2 rounded-xl border border-linha bg-white p-3">
        <Selecao name="obra" defaultValue={sel ?? ""} className="w-auto" aria-label="Obra">{obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}</Selecao>
        <Botao type="submit" variante="secundario">Ver</Botao>
        {sel && <><a href={`/api/auditoria-obra/${sel}?formato=pdf`} target="_blank" className="rounded-lg bg-palla-azul px-4 py-2 text-sm font-semibold text-white">Exportar PDF</a><a href={`/api/auditoria-obra/${sel}?formato=csv`} className="rounded-lg border border-palla-azul px-4 py-2 text-sm font-semibold text-palla-azul">Exportar planilha (CSV)</a></>}
      </form>
      {!q ? <Vazio>Nenhuma obra disponível.</Vazio> : (
        <Cartao titulo={`${q.obra.nome} — ${q.linhas.length} funcionário(s) · ${q.linhas.filter((l) => l.situacao === "ATENDE").length} atendem tudo`} acao={<span className="text-xs text-tinta-suave">Gerado {fmtDataHora(q.geradoEm)}</span>}>
          {q.linhas.length === 0 ? <Aviso tom="info">Nenhum funcionário com alocação vigente nesta obra.</Aviso> : (
            <div className="-mx-5 overflow-x-auto">
              <table className="text-xs">
                <thead><tr>
                  <th className="sticky left-0 bg-white px-4 py-2 text-left font-medium text-tinta-suave">Funcionário</th>
                  <th className="px-2 py-2 font-medium text-tinta-suave">ASO</th>
                  {q.cursos.map((k) => <th key={k.id} className="h-28 px-1 align-bottom font-medium text-tinta-suave"><span className="inline-block whitespace-nowrap [writing-mode:vertical-rl] rotate-180" title={k.titulo}>{k.codigo}</span></th>)}
                  <th className="px-3 py-2 font-medium text-tinta-suave">Geral</th>
                </tr></thead>
                <tbody className="divide-y divide-linha">
                  {q.linhas.map((l) => (
                    <tr key={l.colaborador.id}>
                      <td className="sticky left-0 bg-white px-4 py-2 text-sm"><Link href={`/admin/colaboradores/${l.colaborador.id}`} className="font-medium text-palla-azul hover:underline">{l.colaborador.nome}</Link><span className="block text-xs text-tinta-suave">{l.colaborador.funcao.nome}{l.colaborador.matriculaRh ? ` · mat. ${l.colaborador.matriculaRh}` : ""}</span></td>
                      <td className="px-2 text-center">{l.aso === null ? <span title="Sem ASO">—</span> : l.aso ? "✔" : "✘"}</td>
                      {l.celulas.map((x) => (
                        <td key={x.cursoId} className="px-1 py-2 text-center">
                          {!x.situacao ? <span className="text-slate-300">·</span> : x.cert
                            ? <a href={`/verificar/${x.cert.codigo}`} target="_blank" title={`${x.cert.numero}${x.validoAte ? ` · até ${fmtData(x.validoAte)}` : ""}`} className={`inline-grid h-6 w-6 place-items-center rounded font-bold ${x.situacao === "ATENDE" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>{x.situacao === "ATENDE" ? "✔" : "!"}</a>
                            : <span title={ROTULO_SITUACAO[x.situacao]} className={`inline-grid h-6 w-6 place-items-center rounded font-bold ${x.situacao === "ATENDE" ? "bg-emerald-100 text-emerald-800" : x.situacao === "VENCIDO" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{x.situacao === "ATENDE" ? "✔" : x.situacao === "VENCIDO" ? "!" : "…"}</span>}
                        </td>
                      ))}
                      <td className="px-3"><Selo cor={COR[l.situacao]}>{ROTULO_SITUACAO[l.situacao]}</Selo></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-3 text-xs text-tinta-suave">✔ atende (toque para verificar o certificado) · … pendente · ! vencido · células vazias: o treinamento não é exigido para a função.</p>
        </Cartao>
      )}
    </>
  );
}
