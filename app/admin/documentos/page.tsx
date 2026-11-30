import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { AreaTexto, Botao, Campo, Cartao, Entrada, LinkBotao, Selecao, Selo, Tabela, TituloPagina, Vazio } from "@/components/ui";
import { fmtData } from "@/lib/formato";
import { pode } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { categoriaPermite, categorias, ESCOPO, listarCentral, SITUACAO_REVISAO, type FiltroCentral } from "@/lib/servicos/central";
import { obrasVisiveis } from "@/lib/servicos/escopo";
import { criarDocumentoAcao } from "./acoes";

export const metadata = { title: "Documentos da Palla" };
export const dynamic = "force-dynamic";

export default async function Documentos({ searchParams }: { searchParams: Promise<FiltroCentral> }) {
  const a = await exigirEquipe("documento.central");
  const f = await searchParams;
  const vis = await obrasVisiveis(a);
  const [lista, cats, obras, unidades, empresas, colabs] = await Promise.all([
    listarCentral(a, f), categorias(),
    db.query.obras.findMany({ where: eq(schema.obras.ativa, true), orderBy: asc(schema.obras.nome) }).then((l) => (vis ? l.filter((o) => vis.includes(o.id)) : l)),
    db.query.unidades.findMany(), db.query.empresas.findMany(),
    pode(a, "documento.gerir") ? db.query.colaboradores.findMany({ orderBy: asc(schema.colaboradores.nome) }) : Promise.resolve([]),
  ]);
  const minhasCats = cats.filter((c) => categoriaPermite(a, c));
  const hoje = new Date();
  const lideranca = a.perfil === "GESTOR_OBRA";
  return (
    <>
      <TituloPagina titulo={lideranca ? "Documentos da obra" : "Documentos da Palla"} subtitulo={lideranca ? "Versões vigentes dos documentos das suas obras. Abrir e baixar fica registrado." : "PGR, PCMSO e demais documentos de SST por empresa, unidade, obra ou funcionário, com revisões e aprovação."}
        acao={a.perfil === "ADMIN" ? <LinkBotao href="/admin/documentos/categorias" variante="secundario">Categorias e acessos</LinkBotao> : undefined} />
      <form className="mb-5 grid gap-2 rounded-2xl border border-linha bg-white p-3 shadow-cartao sm:grid-cols-2 lg:grid-cols-5">
        <Entrada name="busca" placeholder="Título" defaultValue={f.busca} aria-label="Título" />
        <Selecao name="categoria" defaultValue={f.categoria ?? ""} aria-label="Categoria"><option value="">Todas as categorias</option>{minhasCats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Selecao>
        <Selecao name="obra" defaultValue={f.obra ?? ""} aria-label="Obra"><option value="">Todas as obras</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</Selecao>
        {!lideranca && <Selecao name="situacao" defaultValue={f.situacao ?? ""} aria-label="Situação"><option value="">Qualquer situação</option>{Object.entries(SITUACAO_REVISAO).map(([k, v]) => <option key={k} value={k}>{v.rotulo}</option>)}</Selecao>}
        <Botao type="submit">Filtrar</Botao>
      </form>
      <div className="grid gap-5 xl:grid-cols-[1.7fr_1fr]">
        <Cartao titulo={`Documentos (${lista.length})`}>
          {lista.length === 0 ? <Vazio>Nenhum documento.</Vazio> : (
            <Tabela cabecalho={["Documento", "Categoria", "Escopo", "Revisão vigente", "Próx. revisão / vencimento", ""]}>
              {lista.map((x) => {
                const p = x.principal;
                const venc = p.validoAte && p.validoAte < hoje;
                return (
                  <tr key={x.serieId} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5"><Link href={`/admin/documentos/${x.serieId}`} className="font-medium text-palla-azul hover:underline">{p.titulo}</Link>{p.setor && <span className="block text-xs text-tinta-suave">{p.setor}</span>}</td>
                    <td className="px-5 text-xs">{x.categoria?.codigo}{x.categoria?.sensivel && <Selo cor="vermelho">sensível</Selo>}</td>
                    <td className="px-5 text-xs">{ESCOPO[p.escopo ?? ""]}{p.obra ? ` · ${p.obra.nome}` : p.unidade ? ` · ${p.unidade.nome}` : ""}</td>
                    <td className="px-5 text-xs">{x.vigente ? <>rev. {x.vigente.revisao} <Selo cor="verde">vigente</Selo></> : <Selo cor="amarelo">sem vigente</Selo>}{x.emRevisao && !lideranca && <span className="block text-amber-700">rev. {x.emRevisao.revisao} em revisão</span>}</td>
                    <td className="px-5 text-xs">{p.proximaRevisao ? `rev. ${fmtData(p.proximaRevisao)}` : "—"}<span className={`block ${venc ? "font-semibold text-red-700" : ""}`}>{p.validoAte ? `vence ${fmtData(p.validoAte)}` : ""}</span></td>
                    <td className="px-5">{x.vigente?.arquivoPath && <a href={`/api/documentos/${x.vigente.id}`} target="_blank" className="text-xs font-semibold text-palla-azul hover:underline">Abrir</a>}</td>
                  </tr>
                );
              })}
            </Tabela>
          )}
        </Cartao>
        {pode(a, "documento.gerir") && (
          <Cartao titulo="Adicionar documento">
            <Formulario acao={criarDocumentoAcao} rotulo="Enviar para aprovação">
              <Campo rotulo="Categoria"><Selecao name="categoriaId" required defaultValue=""><option value="" disabled>Escolha</option>{minhasCats.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Selecao></Campo>
              <Campo rotulo="Título"><Entrada name="titulo" required placeholder="Ex.: PGR — Obra FEMSA RS" /></Campo>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Escopo"><Selecao name="escopo" defaultValue="OBRA">{Object.entries(ESCOPO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selecao></Campo>
                <Campo rotulo="Empresa"><Selecao name="empresaId">{empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Selecao></Campo>
                <Campo rotulo="Obra (se escopo obra)"><Selecao name="obraId" defaultValue=""><option value="">—</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</Selecao></Campo>
                <Campo rotulo="Unidade (se escopo unidade)"><Selecao name="unidadeId" defaultValue=""><option value="">—</option>{unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</Selecao></Campo>
              </div>
              <Campo rotulo="Funcionário (se escopo funcionário)"><Selecao name="colaboradorId" defaultValue=""><option value="">—</option>{colabs.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</Selecao></Campo>
              <div className="grid gap-3 sm:grid-cols-2">
                <Campo rotulo="Setor responsável"><Entrada name="setor" placeholder="SST" /></Campo>
                <Campo rotulo="Revisão"><Entrada name="revisao" required defaultValue="00" /></Campo>
                <Campo rotulo="Data de emissão"><Entrada name="emitidoEm" type="date" /></Campo>
                <Campo rotulo="Próxima revisão"><Entrada name="proximaRevisao" type="date" /></Campo>
                <Campo rotulo="Vencimento"><Entrada name="validoAte" type="date" /></Campo>
              </div>
              <Campo rotulo="Observações"><AreaTexto name="observacao" rows={2} /></Campo>
              <Campo rotulo="PDF principal (ou fotos)"><input type="file" name="arquivo" multiple accept="application/pdf,image/jpeg,image/png" className="text-sm" required /></Campo>
              <p className="text-xs text-tinta-suave">Entra como "em revisão". Depois da aprovação vira a versão vigente.</p>
            </Formulario>
          </Cartao>
        )}
      </div>
    </>
  );
}
