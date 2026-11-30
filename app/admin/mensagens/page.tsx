import { Formulario } from "@/components/formulario";
import { AreaTexto, Campo, Cartao, Entrada, TituloPagina } from "@/components/ui";
import { fmtDataHora } from "@/lib/formato";
import { exigirEquipe } from "@/lib/sessao";
import { listarModelos, VARIAVEIS } from "@/lib/servicos/mensagens";
import { salvarModeloAcao } from "../admissoes/acoes";

export const metadata = { title: "Modelos de mensagem" };
export const dynamic = "force-dynamic";

export default async function ModelosMensagem() {
  await exigirEquipe("mensagem.editar");
  const modelos = await listarModelos();
  return (
    <>
      <TituloPagina titulo="Modelos de mensagem (WhatsApp)" subtitulo={`Textos usados nos botões de WhatsApp. Variáveis: ${VARIAVEIS.map((v) => `{{${v}}}`).join(" ")}. Nunca coloque CPF, documentos ou dados de saúde: a mensagem leva só o link do portal.`} />
      <div className="grid gap-5 lg:grid-cols-2">
        {modelos.map((m) => (
          <Cartao key={m.id} titulo={m.titulo}>
            <Formulario acao={salvarModeloAcao.bind(null, m.id)} rotulo="Salvar modelo">
              <p className="text-xs uppercase text-tinta-suave">{m.codigo}{m.atualizadoPorNome && ` · alterado ${fmtDataHora(m.atualizadoEm)} por ${m.atualizadoPorNome}`}</p>
              <Campo rotulo="Título"><Entrada name="titulo" defaultValue={m.titulo} required /></Campo>
              <Campo rotulo="Texto"><AreaTexto name="texto" rows={6} defaultValue={m.texto} required /></Campo>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ativo" defaultChecked={m.ativo} className="h-4 w-4" /> Ativo</label>
            </Formulario>
          </Cartao>
        ))}
      </div>
    </>
  );
}
