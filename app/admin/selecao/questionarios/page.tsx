import Link from "next/link";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { Campo, Cartao, Entrada, Selecao, Selo, TituloPagina, Vazio } from "@/components/ui";
import { fmtData } from "@/lib/formato";
import { pode } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { listarQuestionarios } from "@/lib/servicos/selecao";
import { criarQuestionarioAcao } from "../acoes";

export const metadata = { title: "Questionários de seleção" };
export const dynamic = "force-dynamic";

const COR: Record<string, string> = { PUBLICADA: "verde", RASCUNHO: "amarelo", ARQUIVADA: "cinza" };

export default async function Questionarios() {
  const a = await exigirEquipe("selecao.ver");
  const [lista, funcoes] = await Promise.all([listarQuestionarios(a), db.query.funcoes.findMany({ orderBy: asc(schema.funcoes.ordem) })]);
  return (
    <>
      <TituloPagina titulo="Questionários de seleção" subtitulo="Um questionário por função. Cada publicação gera uma versão nova; quem já respondeu continua vinculado à versão que respondeu." />
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Cartao titulo="Questionários">
          {!lista.length ? <Vazio>Nenhum questionário.</Vazio> : (
            <ul className="divide-y divide-linha">
              {lista.map((q) => (
                <li key={q.id} className="py-3 first:pt-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{q.titulo}</span>
                    {q.exemplo && <Selo cor="amarelo">exemplo – revisar</Selo>}
                    <span className="text-xs text-tinta-suave">{q.funcao?.nome ?? "sem função"}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-2 text-sm">
                    {q.versoes.map((v) => (
                      <Link key={v.id} href={`/admin/selecao/questionarios/${v.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-linha px-2 py-1 hover:border-palla-azul">
                        v{v.numero} <Selo cor={COR[v.status]}>{v.status.toLowerCase()}</Selo>
                        <span className="text-xs text-tinta-suave">{v.perguntas.length} perguntas{v.publicadaEm ? ` · ${fmtData(v.publicadaEm)}` : ""}</span>
                      </Link>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
        {pode(a, "questionario.editar") && (
          <Cartao titulo="Novo questionário">
            <Formulario acao={criarQuestionarioAcao} rotulo="Criar e editar">
              <Campo rotulo="Título"><Entrada name="titulo" required placeholder="Ex.: Montador — seleção 2027" /></Campo>
              <Campo rotulo="Função"><Selecao name="funcaoId"><option value="">—</option>{funcoes.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}</Selecao></Campo>
            </Formulario>
          </Cartao>
        )}
      </div>
    </>
  );
}
