import { and, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { Campo, Cartao, Entrada, Selecao, Selo, TituloPagina, Vazio } from "@/components/ui";
import { exigirEquipe } from "@/lib/sessao";
import { alterarObraAcao, criarEquipeAcao, criarUnidadeAcao } from "./acoes";

export const metadata = { title: "Unidades e equipes" };
export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { PLANEJADA: "Planejada", EM_ANDAMENTO: "Em andamento", CONCLUIDA: "Concluída", SUSPENSA: "Suspensa" };

export default async function Organizacao() {
  await exigirEquipe("obra.gerir");
  const [empresas, unidades, obras, equipes, lideres, alocadas] = await Promise.all([
    db.query.empresas.findMany(),
    db.query.unidades.findMany({ with: { empresa: true }, orderBy: (u, { asc }) => asc(u.nome) }),
    db.query.obras.findMany({ with: { unidade: true, gestor: true, contratante: true }, orderBy: (o, { asc }) => asc(o.codigo) }),
    db.query.equipes.findMany({ with: { obra: true, lider: true } }),
    db.query.usuarios.findMany({ where: and(inArray(schema.usuarios.perfil, ["GESTOR_OBRA"]), eq(schema.usuarios.ativo, true)) }),
    db.select({ obraId: schema.alocacoes.obraId }).from(schema.alocacoes).where(isNull(schema.alocacoes.fim)),
  ]);
  const qtd = (obraId: string) => alocadas.filter((x) => x.obraId === obraId).length;
  return (
    <>
      <TituloPagina titulo="Unidades, obras e equipes" subtitulo="Empresa → unidade → obra → equipe. O encarregado vê os colaboradores das obras que gere, das equipes que lidera e das obras autorizadas." />
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          <Cartao titulo="Obras">
            {!obras.length ? <Vazio>Nenhuma obra.</Vazio> : (
              <ul className="divide-y divide-linha">
                {obras.map((o) => (
                  <li key={o.id} className="py-3 first:pt-0">
                    <details>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                        <span className="font-mono text-xs">{o.codigo}</span><span className="font-medium">{o.nome}</span>
                        <Selo cor={o.status === "EM_ANDAMENTO" ? "verde" : o.status === "PLANEJADA" ? "azul" : "cinza"}>{STATUS[o.status]}</Selo>
                        <span className="text-xs text-tinta-suave">{o.unidade?.nome ?? "sem unidade"} · {o.cidade ?? "—"}{o.uf ? `/${o.uf}` : ""} · gestor {o.gestor?.nome ?? "—"} · {qtd(o.id)} alocados</span>
                      </summary>
                      <Formulario acao={alterarObraAcao.bind(null, o.id)} rotulo="Salvar" className="mt-3 grid gap-3 sm:grid-cols-2">
                        <Campo rotulo="Unidade"><Selecao name="unidadeId" defaultValue={o.unidadeId ?? ""}><option value="">—</option>{unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</Selecao></Campo>
                        <Campo rotulo="Situação"><Selecao name="status" defaultValue={o.status}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selecao></Campo>
                        <Campo rotulo="Cidade"><Entrada name="cidade" defaultValue={o.cidade ?? ""} /></Campo>
                        <Campo rotulo="UF"><Entrada name="uf" maxLength={2} defaultValue={o.uf ?? ""} /></Campo>
                        <Campo rotulo="Gestor da obra"><Selecao name="gestorId" defaultValue={o.gestorId ?? ""}><option value="">—</option>{lideres.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</Selecao></Campo>
                      </Formulario>
                      <ul className="mt-3 space-y-1 text-sm">
                        {equipes.filter((e) => e.obraId === o.id).map((e) => <li key={e.id}>Equipe <b>{e.nome}</b> · líder {e.lider?.nome ?? "—"}</li>)}
                      </ul>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </Cartao>
        </div>
        <div className="space-y-5">
          <Cartao titulo="Unidades">
            {unidades.length > 0 && <ul className="mb-4 space-y-1 text-sm">{unidades.map((u) => <li key={u.id}><b>{u.nome}</b> · {u.empresa.nome}{u.cidade ? ` · ${u.cidade}/${u.uf ?? ""}` : ""}</li>)}</ul>}
            <Formulario acao={criarUnidadeAcao} rotulo="Cadastrar unidade" limparAoConcluir>
              <Campo rotulo="Empresa"><Selecao name="empresaId">{empresas.map((e) => <option key={e.id} value={e.id}>{e.nome}</option>)}</Selecao></Campo>
              <Campo rotulo="Nome"><Entrada name="nome" required placeholder="Ex.: Regional Sul" /></Campo>
              <div className="grid grid-cols-[1fr_70px] gap-3"><Campo rotulo="Cidade"><Entrada name="cidade" /></Campo><Campo rotulo="UF"><Entrada name="uf" maxLength={2} /></Campo></div>
            </Formulario>
          </Cartao>
          <Cartao titulo="Nova equipe">
            <Formulario acao={criarEquipeAcao} rotulo="Cadastrar equipe" limparAoConcluir>
              <Campo rotulo="Obra"><Selecao name="obraId" required>{obras.map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nome}</option>)}</Selecao></Campo>
              <Campo rotulo="Nome"><Entrada name="nome" required placeholder="Ex.: Montagem cobertura" /></Campo>
              <Campo rotulo="Líder (gestor de obra)" ajuda="O líder passa a ver os colaboradores desta obra."><Selecao name="liderId"><option value="">—</option>{lideres.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</Selecao></Campo>
            </Formulario>
          </Cartao>
        </div>
      </div>
    </>
  );
}
