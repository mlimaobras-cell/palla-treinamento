import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { Campo, Cartao, Entrada, TituloPagina } from "@/components/ui";
import { NOME_PERFIL } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { salvarCategoriaAcao } from "../acoes";

export const metadata = { title: "Categorias de documento" };
export const dynamic = "force-dynamic";
const PERFIS = ["RH", "SST", "RESPONSAVEL_TECNICO", "INSTRUTOR", "GESTOR_OBRA", "DIRECAO"] as const;

function Form({ c }: { c?: typeof schema.documentoCategorias.$inferSelect }) {
  return (
    <Formulario acao={salvarCategoriaAcao.bind(null, c?.id ?? null)} rotulo={c ? "Salvar" : "Criar categoria"} className="space-y-3">
      {!c && <Campo rotulo="Código"><Entrada name="codigo" required placeholder="EX.: LAUDO_NR13" /></Campo>}
      <Campo rotulo="Nome"><Entrada name="nome" defaultValue={c?.nome} required /></Campo>
      <fieldset className="text-sm"><legend className="mb-1 font-medium">Perfis com acesso (o administrador sempre tem)</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">{PERFIS.map((p) => <label key={p} className="flex items-center gap-1.5"><input type="checkbox" name="perfis" value={p} defaultChecked={c?.perfis.includes(p)} />{NOME_PERFIL[p]}</label>)}</div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sensivel" defaultChecked={c?.sensivel} /> Sensível (registra cada abertura e download)</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="aprovadorDiferente" defaultChecked={c?.aprovadorDiferente ?? true} /> Aprovação por pessoa diferente de quem enviou</label>
      {c && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="ativo" defaultChecked={c.ativo} /> Ativa</label>}
    </Formulario>
  );
}

export default async function Categorias() {
  const a = await exigirEquipe("documento.central");
  if (a.perfil !== "ADMIN") redirect("/admin/documentos");
  const cats = await db.query.documentoCategorias.findMany({ orderBy: asc(schema.documentoCategorias.ordem) });
  return (
    <>
      <TituloPagina titulo="Categorias de documento" subtitulo="Para cada categoria: quem vê, se é sensível e se a aprovação exige outra pessoa. A liderança só vê versões vigentes das próprias obras." />
      <div className="grid gap-5 lg:grid-cols-2">
        <Cartao titulo="Nova categoria"><Form /></Cartao>
        {cats.map((c) => <Cartao key={c.id} titulo={`${c.codigo} — ${c.nome}`}><Form c={c} /></Cartao>)}
      </div>
    </>
  );
}
