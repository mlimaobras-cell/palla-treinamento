import Link from "next/link";
import { and, asc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { Campo, Cartao, Entrada, LinkBotao, Selecao, Selo, Tabela, TituloPagina, Vazio } from "@/components/ui";
import { fmtData } from "@/lib/formato";
import { exigirEquipe } from "@/lib/sessao";
import { listarAdmissoes, PRAZO_LINK_PADRAO_DIAS, SITUACAO_ADMISSAO, TIPOS_CONTRATACAO } from "@/lib/servicos/admissoes";
import { novaAdmissaoAcao } from "./acoes";

export const metadata = { title: "Admissões" };
export const dynamic = "force-dynamic";

export default async function Admissoes({ searchParams }: { searchParams: Promise<{ situacao?: string; candidatura?: string }> }) {
  const a = await exigirEquipe("admissao.gerir");
  const f = await searchParams;
  const [lista, todas, funcoes, obras, empresas, aprovadas] = await Promise.all([
    listarAdmissoes(a, { status: f.situacao }),
    listarAdmissoes(a),
    db.query.funcoes.findMany({ orderBy: asc(schema.funcoes.ordem) }),
    db.query.obras.findMany({ where: eq(schema.obras.ativa, true), orderBy: asc(schema.obras.nome) }),
    db.query.empresas.findMany().then((l) => l.sort((x, y) => Number(y.propria) - Number(x.propria))),
    db.select({ id: schema.candidaturas.id, nome: schema.pessoas.nome, funcao: schema.funcoes.nome })
      .from(schema.candidaturas)
      .innerJoin(schema.pessoas, eq(schema.pessoas.id, schema.candidaturas.pessoaId))
      .leftJoin(schema.funcoes, eq(schema.funcoes.id, schema.candidaturas.funcaoId))
      .leftJoin(schema.admissoes, eq(schema.admissoes.candidaturaId, schema.candidaturas.id))
      .where(and(eq(schema.candidaturas.status, "APROVADA"), isNull(schema.admissoes.id))),
  ]);
  return (
    <>
      <TituloPagina titulo="Admissões" subtitulo="Link individual para o candidato enviar os documentos pelo celular, conferência, exame admissional (só o ASO) e contratação."
        acao={<LinkBotao href="/admin/mensagens" variante="secundario">Modelos de mensagem</LinkBotao>} />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href="/admin/admissoes" className="rounded-full border border-linha bg-white px-3 py-1 hover:border-palla-azul">Todas <b className="tabular-nums">{todas.length}</b></Link>
        {Object.entries(SITUACAO_ADMISSAO).map(([s, v]) => (
          <Link key={s} href={`/admin/admissoes?situacao=${s}`} className={`rounded-full border bg-white px-3 py-1 hover:border-palla-azul ${f.situacao === s ? "border-palla-azul" : "border-linha"}`}>{v.rotulo} <b className="tabular-nums">{todas.filter((x) => x.status === s).length}</b></Link>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Cartao titulo={`Admissões (${lista.length})`}>
          {lista.length === 0 ? <Vazio>Nenhuma admissão nesta situação.</Vazio> : (
            <Tabela cabecalho={["Pessoa", "Função", "Obra", "Situação", "Atualizada"]}>
              {lista.map((x) => (
                <tr key={x.id} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5"><Link href={`/admin/admissoes/${x.id}`} className="font-medium text-palla-azul hover:underline">{x.pessoa.nome}</Link></td>
                  <td className="px-5">{x.funcao.nome}</td>
                  <td className="px-5">{x.obra?.nome ?? "—"}</td>
                  <td className="px-5"><Selo cor={SITUACAO_ADMISSAO[x.status].cor}>{SITUACAO_ADMISSAO[x.status].rotulo}</Selo></td>
                  <td className="px-5">{fmtData(x.atualizadoEm)}</td>
                </tr>
              ))}
            </Tabela>
          )}
        </Cartao>
        <Cartao titulo="Nova admissão">
          <Formulario acao={novaAdmissaoAcao} rotulo="Criar e gerar link">
            <Campo rotulo="A partir de candidatura aprovada" ajuda="Ou deixe em branco e preencha os dados abaixo.">
              <Selecao name="candidaturaId" defaultValue={f.candidatura ?? ""}><option value="">— cadastro direto —</option>{aprovadas.map((c) => <option key={c.id} value={c.id}>{c.nome} · {c.funcao ?? "sem função"}</option>)}</Selecao>
            </Campo>
            <details className="rounded-lg border border-linha p-3 text-sm">
              <summary className="cursor-pointer font-medium">Cadastro direto (sem candidatura)</summary>
              <div className="mt-3 space-y-3">
                <Campo rotulo="Nome completo"><Entrada name="nome" /></Campo>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo rotulo="CPF"><Entrada name="cpf" inputMode="numeric" /></Campo>
                  <Campo rotulo="Celular (WhatsApp)"><Entrada name="telefone" type="tel" /></Campo>
                </div>
                <Campo rotulo="E-mail (opcional)"><Entrada name="email" type="email" /></Campo>
              </div>
            </details>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Função"><Selecao name="funcaoId" defaultValue=""><option value="">(da candidatura)</option>{funcoes.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</Selecao></Campo>
              <Campo rotulo="Obra prevista"><Selecao name="obraId" defaultValue=""><option value="">A definir</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</Selecao></Campo>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Tipo de contratação"><Selecao name="tipoContratacao" defaultValue="EXPERIENCIA">{Object.entries(TIPOS_CONTRATACAO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selecao></Campo>
              <Campo rotulo="Empresa"><Selecao name="empresaId">{empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Selecao></Campo>
            </div>
            <Campo rotulo="Prazo do link (dias)" ajuda="De 1 a 30. Pode ser reemitido ou cancelado depois."><Entrada name="validadeDias" type="number" min={1} max={30} defaultValue={PRAZO_LINK_PADRAO_DIAS} /></Campo>
          </Formulario>
        </Cartao>
      </div>
    </>
  );
}
