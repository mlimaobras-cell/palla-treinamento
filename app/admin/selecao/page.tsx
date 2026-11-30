import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Icone } from "@/components/icones";
import { Botao, Cartao, Entrada, LinkBotao, Selecao, Selo, Tabela, TituloPagina, Vazio } from "@/components/ui";
import { fmtData } from "@/lib/formato";
import { exigirEquipe } from "@/lib/sessao";
import { listarCandidaturas, SITUACAO, type FiltrosSelecao } from "@/lib/servicos/selecao";

export const metadata = { title: "Seleção de candidatos" };
export const dynamic = "force-dynamic";

export default async function Selecao_({ searchParams }: { searchParams: Promise<FiltrosSelecao> }) {
  const a = await exigirEquipe("selecao.ver");
  const f = await searchParams;
  const [lista, funcoes] = await Promise.all([
    listarCandidaturas(a, f),
    db.query.funcoes.findMany({ orderBy: asc(schema.funcoes.ordem) }),
  ]);
  const porSituacao = Object.keys(SITUACAO).filter((s) => s !== "RASCUNHO").map((s) => ({ s, n: lista.filter((c) => c.status === s).length }));
  return (
    <>
      <TituloPagina titulo="Seleção de candidatos" subtitulo="Candidaturas enviadas pelo portal Trabalhe na Palla. A nota é só apoio; a decisão fica registrada com seu nome."
        acao={<div className="flex gap-2"><LinkBotao href="/trabalhe" variante="secundario">Ver portal do candidato</LinkBotao><LinkBotao href="/admin/selecao/questionarios"><Icone nome="questionario" className="h-4 w-4" />Questionários</LinkBotao></div>} />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        {porSituacao.map(({ s, n }) => (
          <Link key={s} href={`/admin/selecao?situacao=${s}`} className="rounded-full border border-linha bg-white px-3 py-1 hover:border-palla-azul">{SITUACAO[s].rotulo} <b className="tabular-nums">{n}</b></Link>
        ))}
      </div>
      <form className="mb-5 grid gap-2 rounded-2xl border border-linha bg-white p-3 shadow-cartao sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(140px,1fr))]">
        <Entrada name="busca" placeholder="Nome" defaultValue={f.busca} aria-label="Nome" />
        <Selecao name="funcao" defaultValue={f.funcao ?? ""} aria-label="Função"><option value="">Todas as funções</option>{funcoes.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</Selecao>
        <Entrada name="cidade" placeholder="Cidade" defaultValue={f.cidade} aria-label="Cidade" />
        <Selecao name="situacao" defaultValue={f.situacao ?? ""} aria-label="Situação"><option value="">Qualquer situação</option>{Object.entries(SITUACAO).filter(([k]) => k !== "RASCUNHO").map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}</Selecao>
        <Entrada name="notaMin" type="number" min={0} max={100} placeholder="Nota mínima" defaultValue={f.notaMin} aria-label="Nota mínima" />
        <Botao type="submit">Filtrar</Botao>
      </form>
      <Cartao titulo={`Candidaturas (${lista.length})`}>
        {lista.length === 0 ? <Vazio>Nenhuma candidatura com esses filtros.</Vazio> : (
          <Tabela cabecalho={["Candidato", "Função", "Cidade", "Nota", "Situação", "Enviada"]}>
            {lista.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-5 py-2.5"><Link href={`/admin/selecao/${c.id}`} className="font-medium text-palla-azul hover:underline">{c.pessoa.nome}</Link></td>
                <td className="px-5">{c.funcao?.nome ?? "—"}</td>
                <td className="px-5">{c.cidade ? `${c.cidade}/${c.uf ?? ""}` : "—"}</td>
                <td className="px-5 tabular-nums">{c.nota ?? "—"}{c.eliminatoria && <Selo cor="vermelho">eliminatória</Selo>}</td>
                <td className="px-5"><Selo cor={SITUACAO[c.status].cor}>{SITUACAO[c.status].rotulo}</Selo></td>
                <td className="px-5">{c.enviadaEm ? fmtData(c.enviadaEm) : "—"}</td>
              </tr>
            ))}
          </Tabela>
        )}
      </Cartao>
    </>
  );
}
