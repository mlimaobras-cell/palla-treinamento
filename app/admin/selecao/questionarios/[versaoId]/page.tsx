import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulario } from "@/components/formulario";
import { Aviso, Cartao, Selo, TituloPagina } from "@/components/ui";
import { fmtDataHora } from "@/lib/formato";
import { pode } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { versaoQuestionario } from "@/lib/servicos/selecao";
import { novaVersaoAcao, publicarAcao, salvarQuestionarioAcao } from "../../acoes";
import { EditorQuestionario } from "./editor";

export const dynamic = "force-dynamic";

export default async function VersaoQuestionario({ params }: { params: Promise<{ versaoId: string }> }) {
  const a = await exigirEquipe("selecao.ver");
  const { versaoId } = await params;
  const v = await versaoQuestionario(a, versaoId);
  if (!v) notFound();
  const editar = pode(a, "questionario.editar");
  const rascunho = v.status === "RASCUNHO";
  return (
    <>
      <TituloPagina titulo={`${v.questionario.titulo} — versão ${v.numero}`} subtitulo={`${v.questionario.funcao?.nome ?? "Sem função"} · ${v.status === "PUBLICADA" ? `publicada em ${fmtDataHora(v.publicadaEm)} por ${v.publicadaPorNome}` : v.status === "ARQUIVADA" ? "versão anterior (arquivada)" : "rascunho"}`}
        acao={<Link href="/admin/selecao/questionarios" className="text-sm font-medium text-palla-azul">← Questionários</Link>} />
      {rascunho && editar ? (
        <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
          <EditorQuestionario inicial={v.perguntas} instrucoesIniciais={v.instrucoes ?? ""} salvar={salvarQuestionarioAcao.bind(null, v.id)} />
          <Cartao titulo="Publicar">
            <p className="mb-3 text-sm text-tinta-suave">Salve o rascunho antes. Ao publicar, esta versão passa a valer para novas candidaturas da função; a anterior fica arquivada e as respostas antigas continuam ligadas a ela.</p>
            <Formulario acao={publicarAcao.bind(null, v.id)} rotulo={`Publicar versão ${v.numero}`}><span /></Formulario>
          </Cartao>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1.7fr_1fr]">
          <Cartao titulo={`Perguntas (${v.perguntas.length})`}>
            {v.instrucoes && <p className="mb-3 text-sm text-tinta-suave">{v.instrucoes}</p>}
            <ol className="space-y-4 text-sm">
              {v.perguntas.map((p, i) => (
                <li key={p.id}>
                  <p className="font-medium">{i + 1}. {p.texto} {p.obrigatoria && <span className="text-palla-vermelho">*</span>} <span className="text-xs font-normal text-tinta-suave">peso {p.peso}</span></p>
                  <ul className="mt-1 space-y-0.5 text-tinta-suave">{p.opcoes.map((o) => <li key={o.id}>• {o.texto} ({o.pontos} pt){o.elimina && <Selo cor="vermelho">eliminatória</Selo>}</li>)}</ul>
                </li>
              ))}
            </ol>
          </Cartao>
          {editar && (
            <Cartao titulo="Alterar">
              <Aviso tom="info">Versão publicada não muda. Crie a próxima versão a partir desta, edite e publique.</Aviso>
              <Formulario acao={novaVersaoAcao.bind(null, v.questionarioId)} rotulo="Criar nova versão" className="mt-3"><span /></Formulario>
            </Cartao>
          )}
        </div>
      )}
    </>
  );
}
