import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulario } from "@/components/formulario";
import { Aviso, Cartao, Entrada, Selo, TituloPagina } from "@/components/ui";
import { fmtData, fmtDataHora, STATUS_MATRICULA } from "@/lib/formato";
import { exigirEquipe } from "@/lib/sessao";
import { cronogramaDoColaborador, ETAPA_EXIGIDA, impactoMudancaRegistro, isoDia } from "@/lib/servicos/cronograma";
import { atorVeObra } from "@/lib/servicos/escopo";
import { gerarCronogramaAcao, inicioObraAcao, mudarRegistroAcao, reagendarAcao } from "../../../turmas/acoes";

export const dynamic = "force-dynamic";
const hora = (d: Date | null) => (d ? new Date(d.getTime() - 3 * 3600_000).toISOString().slice(11, 16) : "");

export default async function Cronograma({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ novaData?: string }> }) {
  const a = await exigirEquipe("turma.gerir");
  const { id } = await params;
  const { novaData } = await searchParams;
  const cr = await cronogramaDoColaborador(id).catch(() => null);
  if (!cr || !(await atorVeObra(a, cr.colaborador.obraId))) notFound();
  const impacto = novaData && /^\d{4}-\d{2}-\d{2}$/.test(novaData) ? await impactoMudancaRegistro(id, novaData) : null;
  const c = cr.colaborador;
  return (
    <>
      <TituloPagina titulo={`Cronograma — ${c.nome}`} subtitulo={`Registro em ${fmtData(c.dataAdmissao)} · início previsto na obra: ${c.inicioObraPrevisto ? fmtData(c.inicioObraPrevisto) : "não informado"}. O sistema sugere; o RH/SST ajusta. Sobreposição é bloqueada.`} />
      <p className="-mt-3 mb-4 text-sm"><Link href={`/admin/colaboradores/${id}`} className="font-medium text-palla-azul hover:underline">← Ficha do funcionário</Link></p>
      <div className="mb-5 space-y-2">
        {cr.sobreposicoes.map(([x, y]) => <Aviso key={x.m.id + y.m.id} tom="erro">Sobreposição: {x.curso.codigo} ({fmtDataHora(x.m.previstoInicio)}) e {y.curso.codigo} ({fmtDataHora(y.m.previstoInicio)}). Reagende um dos dois.</Aviso>)}
        {cr.naoProntos.length > 0 && <Aviso tom="alerta"><b>Não fica pronto antes do início na obra ({fmtData(c.inicioObraPrevisto)}):</b> {cr.naoProntos.map((l) => l.curso.codigo).join(", ")}.</Aviso>}
        {cr.semData.length > 0 && <Aviso tom="info">{cr.semData.length} treinamento(s) sem data: {cr.semData.map((l) => l.curso.codigo).join(", ")}. Use "Sugerir datas".</Aviso>}
      </div>
      <Cartao titulo="Treinamentos">
        <div className="-mx-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-tinta-suave"><tr>{["Treinamento", "Prevista", "Turma", "Presença", "Conclusão", "Prática", "Aprovação", ""].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-linha">
              {cr.linhas.map((l) => (
                <tr key={l.m.id} className="align-top">
                  <td className="px-4 py-2.5"><b>{l.curso.codigo}</b> <span className="text-xs text-tinta-suave">v{l.curso.versao}</span><span className="block text-xs text-tinta-suave">{l.curso.titulo} · {ETAPA_EXIGIDA[l.curso.etapaExigida]}</span><Selo cor={STATUS_MATRICULA[l.m.status].cor}>{STATUS_MATRICULA[l.m.status].rotulo}</Selo></td>
                  <td className="px-4 py-2.5 whitespace-nowrap">{l.m.previstoInicio ? <>{fmtDataHora(l.m.previstoInicio)}<span className="block text-xs text-tinta-suave">até {fmtDataHora(l.m.previstoFim)}</span></> : "—"}</td>
                  <td className="px-4 py-2.5 text-xs">{l.turma ? <Link href={`/admin/turmas/${l.turma.id}`} className="text-palla-azul hover:underline">{l.turma.local}</Link> : "—"}</td>
                  <td className="px-4 py-2.5 text-xs">{l.presenca === "PRESENTE" ? "Presente" : l.presenca === "AUSENTE" ? "Ausente" : "—"}</td>
                  <td className="px-4 py-2.5 text-xs">{l.conclusao ? fmtData(l.conclusao) : "—"}</td>
                  <td className="px-4 py-2.5 text-xs">{l.pratica === "NAO_SE_APLICA" ? "não se aplica" : l.pratica === "VALIDADA" ? <Selo cor="verde">validada</Selo> : <Selo cor="amarelo">pendente</Selo>}</td>
                  <td className="px-4 py-2.5 text-xs">{l.aprovada ? <Selo cor="verde">aprovada</Selo> : "—"}</td>
                  <td className="px-4 py-2.5">
                    {l.pendente && !l.turma && (
                      <details className="text-xs"><summary className="cursor-pointer font-medium text-palla-azul">Reagendar</summary>
                        <Formulario acao={reagendarAcao.bind(null, id, l.m.id)} rotulo="Salvar" className="mt-2 w-64 space-y-2">
                          <Entrada name="data" type="date" required defaultValue={l.m.previstoInicio ? isoDia(l.m.previstoInicio) : ""} />
                          <div className="flex gap-2"><Entrada name="horaInicio" type="time" defaultValue={hora(l.m.previstoInicio) || "08:00"} /><Entrada name="horaFim" type="time" defaultValue={hora(l.m.previstoFim) || "17:00"} /></div>
                          <Entrada name="dataFim" type="date" defaultValue={l.m.previstoFim && l.m.previstoInicio && isoDia(l.m.previstoFim) !== isoDia(l.m.previstoInicio) ? isoDia(l.m.previstoFim) : ""} aria-label="Termina em outro dia" />
                          <Entrada name="motivo" placeholder="Motivo" required />
                        </Formulario>
                      </details>
                    )}
                    {l.m.reagendamentos.length > 0 && <p className="mt-1 text-[11px] text-tinta-suave">{l.m.reagendamentos.length} reagendamento(s); último: {l.m.reagendamentos[0].motivo}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Cartao>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Cartao titulo="Sugerir datas">
          <Formulario acao={gerarCronogramaAcao.bind(null, id)} rotulo="Sugerir">
            <Entrada name="base" type="date" defaultValue={c.dataAdmissao ? isoDia(c.dataAdmissao) : isoDia(new Date())} aria-label="A partir de" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="todos" /> Refazer também os que já têm data</label>
            <Entrada name="motivo" placeholder="Motivo (se refizer)" />
          </Formulario>
        </Cartao>
        <Cartao titulo="Início previsto na obra">
          <Formulario acao={inicioObraAcao.bind(null, id)} rotulo="Salvar">
            <Entrada name="data" type="date" defaultValue={c.inicioObraPrevisto ? isoDia(c.inicioObraPrevisto) : ""} />
            <p className="text-xs text-tinta-suave">Serve para avisar o que não fica pronto antes de a pessoa ir para a obra.</p>
          </Formulario>
        </Cartao>
        <Cartao titulo="Mudar a data de registro">
          <form className="flex gap-2"><Entrada name="novaData" type="date" defaultValue={novaData} required /><button className="rounded-lg border border-palla-azul px-3 text-sm font-semibold text-palla-azul">Ver impacto</button></form>
          {impacto && (
            <div className="mt-3 space-y-2 text-sm">
              <p><b>{impacto.mudancas.length}</b> treinamento(s) pendente(s) mudam de data:</p>
              <ul className="max-h-48 overflow-auto text-xs">{impacto.mudancas.map((x) => <li key={x.matricula.id}>{x.matricula.curso.codigo}: {x.deInicio ? fmtDataHora(x.deInicio) : "sem data"} → {fmtDataHora(x.paraInicio)}</li>)}</ul>
              <p className="text-xs"><b>{impacto.preservados.length}</b> concluído(s) ou aguardando aprovação ficam como estão (evidências preservadas){impacto.emTurma.length ? `; ${impacto.emTurma.length} em turma mantêm a data da turma` : ""}.</p>
              <Formulario acao={mudarRegistroAcao.bind(null, id, novaData!)} rotulo="Aplicar mudança">
                <Entrada name="motivo" placeholder="Motivo" required />
              </Formulario>
            </div>
          )}
        </Cartao>
      </div>
    </>
  );
}
