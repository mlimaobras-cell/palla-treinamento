import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Aviso, Botao, Campo, Cartao, Selecao, TituloPagina } from "@/components/ui";
import { DADOS_GD4, DOCUMENTOS_GD4 } from "@/lib/gd4-modelo";
import { exigirEquipe } from "@/lib/sessao";

export const metadata = { title: "Exportar para o GD4" };
export const dynamic = "force-dynamic";

export default async function ExportarGd4() {
  await exigirEquipe("admissao.gerir");
  const obras = await db.query.obras.findMany({ orderBy: asc(schema.obras.codigo) });
  return (
    <>
      <TituloPagina titulo="Exportar para o GD4" subtitulo="Planilha em Excel com os dados que o Portal já tem, para apoiar o cadastro dos colaboradores no GD4 (Autodoc)." />
      <div className="space-y-5">
        <Cartao titulo="Gerar planilha">
          <form action="/api/colaboradores/exportar-gd4" className="space-y-4">
            <Campo rotulo="Obra" ajuda="Colaboradores desligados e cadastros de teste não entram.">
              <Selecao name="obra" defaultValue=""><option value="">Todas as obras</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}</Selecao>
            </Campo>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="afastados" value="1" /> Incluir afastados</label>
            <Botao type="submit">Baixar planilha (Excel)</Botao>
          </form>
        </Cartao>
        <Aviso tom="alerta">A planilha leva o CPF completo. Guarde e envie só a quem precisa. Cada exportação fica registrada na auditoria.</Aviso>
        <Cartao titulo="O que vem preenchido">
          <p className="text-sm">O que o Portal não tem sai <b>em branco</b>, para completar à mão. Em branco não quer dizer que o documento não existe.</p>
          <dl className="mt-3 divide-y divide-linha text-sm">
            {DADOS_GD4.map((d) => <div key={d.chave} className="grid gap-1 py-2 sm:grid-cols-[200px_1fr]"><dt className="font-medium">{d.titulo}</dt><dd className="text-tinta-suave">{d.origem}</dd></div>)}
            <div className="grid gap-1 py-2 sm:grid-cols-[200px_1fr]"><dt className="font-medium">Documentos</dt><dd className="text-tinta-suave">{DOCUMENTOS_GD4.map((d) => d.titulo).join(", ")}: Sim, Não, N/A ou Vencido, conforme os registros conferidos no Portal.</dd></div>
          </dl>
        </Cartao>
      </div>
    </>
  );
}
