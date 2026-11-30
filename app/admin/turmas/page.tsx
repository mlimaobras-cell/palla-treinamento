import Link from "next/link";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { AreaTexto, Campo, Cartao, Entrada, LinkBotao, Selecao, Selo, Tabela, TituloPagina, Vazio } from "@/components/ui";
import { fmtDataHora } from "@/lib/formato";
import { exigirEquipe } from "@/lib/sessao";
import { listarTurmas, SITUACAO_TURMA } from "@/lib/servicos/turmas";
import { criarTurmaAcao } from "./acoes";

export const metadata = { title: "Turmas" };
export const dynamic = "force-dynamic";

export default async function Turmas({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await exigirEquipe("turma.gerir");
  const f = await searchParams;
  const [turmas, cursos, instrutores, obras] = await Promise.all([
    listarTurmas({ status: f.status }),
    db.query.cursos.findMany({ where: eq(schema.cursos.ativo, true), orderBy: asc(schema.cursos.ordem) }),
    db.query.usuarios.findMany({ where: inArray(schema.usuarios.perfil, ["INSTRUTOR", "RESPONSAVEL_TECNICO", "SST", "ADMIN"]), orderBy: asc(schema.usuarios.nome) }),
    db.query.obras.findMany({ where: eq(schema.obras.ativa, true), orderBy: asc(schema.obras.nome) }),
  ]);
  return (
    <>
      <TituloPagina titulo="Turmas" subtitulo="Turmas presenciais com lista de presença. A data da turma vira a data prevista de cada participante; sobreposição de horário é bloqueada."
        acao={<LinkBotao href="/admin/praticas" variante="secundario">Registro de práticas</LinkBotao>} />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href="/admin/turmas" className="rounded-full border border-linha bg-white px-3 py-1">Todas</Link>
        {Object.entries(SITUACAO_TURMA).map(([k, v]) => <Link key={k} href={`/admin/turmas?status=${k}`} className={`rounded-full border bg-white px-3 py-1 ${f.status === k ? "border-palla-azul" : "border-linha"}`}>{v.rotulo}</Link>)}
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Cartao titulo={`Turmas (${turmas.length})`}>
          {turmas.length === 0 ? <Vazio>Nenhuma turma.</Vazio> : (
            <Tabela cabecalho={["Início", "Treinamento", "Local", "Instrutor", "Participantes", "Situação"]}>
              {turmas.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-5 py-2.5"><Link href={`/admin/turmas/${t.id}`} className="font-medium text-palla-azul hover:underline">{fmtDataHora(t.inicio)}</Link></td>
                  <td className="px-5">{t.curso.codigo} <span className="text-xs text-tinta-suave">v{t.cursoVersao}</span></td>
                  <td className="px-5 text-xs">{t.local}</td>
                  <td className="px-5 text-xs">{t.instrutor?.nome ?? "—"}</td>
                  <td className="px-5 tabular-nums">{t.participacoes.length}{t.vagas ? `/${t.vagas}` : ""}</td>
                  <td className="px-5"><Selo cor={SITUACAO_TURMA[t.status]?.cor ?? "cinza"}>{SITUACAO_TURMA[t.status]?.rotulo ?? t.status}</Selo></td>
                </tr>
              ))}
            </Tabela>
          )}
        </Cartao>
        <Cartao titulo="Nova turma">
          <Formulario acao={criarTurmaAcao} rotulo="Criar turma">
            <Campo rotulo="Treinamento"><Selecao name="cursoId" required defaultValue=""><option value="" disabled>Escolha</option>{cursos.map((c) => <option key={c.id} value={c.id}>{c.codigo} — {c.titulo}</option>)}</Selecao></Campo>
            <div className="grid gap-3 sm:grid-cols-3">
              <Campo rotulo="Data"><Entrada name="data" type="date" required /></Campo>
              <Campo rotulo="Início"><Entrada name="horaInicio" type="time" defaultValue="08:00" /></Campo>
              <Campo rotulo="Fim"><Entrada name="horaFim" type="time" defaultValue="17:00" /></Campo>
            </div>
            <Campo rotulo="Termina em outro dia? (opcional)"><Entrada name="dataFim" type="date" /></Campo>
            <Campo rotulo="Local"><Entrada name="local" required placeholder="Ex.: sala de treinamento da obra" /></Campo>
            <div className="grid gap-3 sm:grid-cols-2">
              <Campo rotulo="Instrutor"><Selecao name="instrutorId" defaultValue=""><option value="">A definir</option>{instrutores.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</Selecao></Campo>
              <Campo rotulo="Obra (opcional)"><Selecao name="obraId" defaultValue=""><option value="">—</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</Selecao></Campo>
            </div>
            <Campo rotulo="Vagas (opcional)"><Entrada name="vagas" type="number" min={1} /></Campo>
            <Campo rotulo="Instruções para os participantes" ajuda="Aparece no portal do funcionário (o que levar, EPI, ponto de encontro)."><AreaTexto name="instrucoes" rows={3} /></Campo>
          </Formulario>
        </Cartao>
      </div>
    </>
  );
}
