import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { Aviso, Cartao, Entrada, Selo, TituloPagina, Vazio } from "@/components/ui";
import { fmtDataHora, STATUS_MATRICULA } from "@/lib/formato";
import { pode } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { FORA_DO_CRONOGRAMA } from "@/lib/servicos/cronograma";
import { fichaTurma, SITUACAO_TURMA } from "@/lib/servicos/turmas";
import { avisarTurmaAcao, cancelarTurmaAcao, incluirAcao, listaAssinadaAcao, presencaAcao, removerAcao } from "../acoes";
import { mensagensDoContexto } from "@/lib/servicos/mensagens";
import { MensagensWhatsapp } from "@/components/mensagens-whatsapp";
import { confirmarMensagemAcao } from "../../admissoes/acoes";

export const dynamic = "force-dynamic";

export default async function Turma({ params }: { params: Promise<{ id: string }> }) {
  const a = await exigirEquipe("turma.gerir");
  const t = await fichaTurma((await params).id);
  if (!t) notFound();
  const dentro = new Set(t.participacoes.map((p) => p.matriculaId));
  const candidatos = (await db.query.matriculas.findMany({
    where: and(eq(schema.matriculas.cursoId, t.cursoId), inArray(schema.matriculas.status, ["MATRICULADO", "EM_ANDAMENTO", "TEORIA_CONCLUIDA", "PENDENTE_PRATICA", "VENCIDO", "REPROVADO"])),
    with: { colaborador: { with: { obra: true } } },
  })).filter((m) => !dentro.has(m.id) && !FORA_DO_CRONOGRAMA.has(m.status) && !m.colaborador.desligadoEm);
  const aberta = t.status === "PLANEJADA";
  const msgs = await mensagensDoContexto("TURMA", t.id);
  const comecou = t.inicio <= new Date();
  return (
    <>
      <TituloPagina titulo={`${t.curso.codigo} — ${t.curso.titulo}`} subtitulo={`Versão ${t.cursoVersao} · ${fmtDataHora(t.inicio)} a ${fmtDataHora(t.fim)} · ${t.local} · instrutor: ${t.instrutor?.nome ?? "a definir"}`}
        acao={<Selo cor={SITUACAO_TURMA[t.status]?.cor ?? "cinza"}>{SITUACAO_TURMA[t.status]?.rotulo ?? t.status}</Selo>} />
      {t.instrucoes && <div className="mb-4"><Aviso tom="info">{t.instrucoes}</Aviso></div>}
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          <Cartao titulo={`Participantes (${t.participacoes.length}${t.vagas ? `/${t.vagas}` : ""})`}
            acao={<a href={`/api/turmas/${t.id}/lista`} target="_blank" className="text-sm font-semibold text-palla-azul hover:underline">Lista de presença (PDF)</a>}>
            {t.participacoes.length === 0 ? <Vazio>Inclua os funcionários ao lado.</Vazio> : comecou && t.status !== "CANCELADA" ? (
              <Formulario acao={presencaAcao.bind(null, t.id)} rotulo="Registrar presença e notas">
                <ul className="divide-y divide-linha text-sm">
                  {t.participacoes.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <Pessoa p={p} t={t} />
                      <span className="flex items-center gap-2">
                        <input type="hidden" name="mid" value={p.matricula.id} />
                        <select name={`p_${p.matricula.id}`} defaultValue={p.presenca ?? "PRESENTE"} className="rounded-lg border border-linha px-2 py-1.5 text-sm"><option value="PRESENTE">Presente</option><option value="AUSENTE">Ausente</option></select>
                        <input name={`n_${p.matricula.id}`} type="number" min={0} max={100} defaultValue={p.nota ?? ""} placeholder="nota" className="w-20 rounded-lg border border-linha px-2 py-1.5 text-sm" />
                      </span>
                    </li>
                  ))}
                </ul>
              </Formulario>
            ) : (
              <>
                <ul className="divide-y divide-linha text-sm">
                  {t.participacoes.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <Pessoa p={p} t={t} />
                      {aberta && !p.presenca && <Formulario acao={removerAcao.bind(null, t.id, p.matricula.id)} rotulo="Retirar" variante="secundario" className="">{null}</Formulario>}
                    </li>
                  ))}
                </ul>
                {aberta && <p className="mt-2 text-xs text-tinta-suave">A presença é registrada a partir do início da turma.</p>}
              </>
            )}
            {(t.curso.exigePratica || t.curso.modalidade === "PRESENCIAL") && (
              <p className="mt-3 text-xs text-tinta-suave">Presença não valida a prática. O certificado só sai depois do registro prático como APTO, feito por profissional autorizado em <Link href="/admin/praticas" className="font-medium text-palla-azul underline">Registro de práticas</Link>.</p>
            )}
          </Cartao>
        </div>
        <div className="space-y-5">
          {aberta && (
            <Cartao titulo="Incluir participantes">
              {candidatos.length === 0 ? <Vazio>Ninguém pendente neste treinamento.</Vazio> : (
                <Formulario acao={incluirAcao.bind(null, t.id)} rotulo="Incluir marcados">
                  <ul className="max-h-80 space-y-1 overflow-auto text-sm">
                    {candidatos.map((m) => (
                      <li key={m.id}><label className="flex items-start gap-2"><input type="checkbox" name="matriculaId" value={m.id} className="mt-1" />
                        <span>{m.colaborador.nome}<span className="block text-xs text-tinta-suave">{m.colaborador.obra?.codigo ?? "sem obra"} · {STATUS_MATRICULA[m.status].rotulo}{m.previstoInicio ? ` · previsto ${fmtDataHora(m.previstoInicio)}` : ""}</span></span>
                      </label></li>
                    ))}
                  </ul>
                </Formulario>
              )}
            </Cartao>
          )}
          {aberta && t.participacoes.length > 0 && (
            <Cartao titulo="Avisar pelo WhatsApp">
              <Formulario acao={avisarTurmaAcao.bind(null, t.id)} rotulo="Preparar mensagens para os participantes" variante="secundario" className="mb-3">{null}</Formulario>
              <MensagensWhatsapp mensagens={msgs} confirmar={confirmarMensagemAcao} />
            </Cartao>
          )}
          <Cartao titulo="Lista assinada (evidência)">
            {t.listaAssinadaPath ? <p className="mb-3 text-sm">Anexada em {fmtDataHora(t.listaAssinadaEm)} · <a href={`/api/turmas/${t.id}/lista-assinada`} target="_blank" className="font-medium text-palla-azul underline">abrir</a></p> : <p className="mb-3 text-sm text-tinta-suave">Imprima a lista, colha as assinaturas e anexe aqui (foto ou PDF).</p>}
            {t.status !== "CANCELADA" && (
              <Formulario acao={listaAssinadaAcao.bind(null, t.id)} rotulo={t.listaAssinadaPath ? "Substituir" : "Anexar"} variante="secundario">
                <input type="file" name="arquivo" multiple accept="image/jpeg,image/png,application/pdf" className="text-sm" />
              </Formulario>
            )}
          </Cartao>
          {aberta && pode(a, "turma.gerir") && (
            <details className="rounded-2xl border border-linha bg-white p-4 text-sm">
              <summary className="cursor-pointer font-medium text-palla-vermelho">Cancelar turma</summary>
              <Formulario acao={cancelarTurmaAcao.bind(null, t.id)} rotulo="Cancelar turma" variante="perigo" className="mt-3 space-y-2"><Entrada name="motivo" placeholder="Motivo" required /></Formulario>
            </details>
          )}
        </div>
      </div>
    </>
  );
}

type Ficha = NonNullable<Awaited<ReturnType<typeof fichaTurma>>>;
function Pessoa({ p, t }: { p: Ficha["participacoes"][number]; t: Ficha }) {
  const m = p.matricula;
  const pratica = m.praticas.some((r) => r.resultado === "APTO");
  return (
    <span>
      <Link href={`/admin/colaboradores/${m.colaborador.id}`} className="font-medium text-palla-azul hover:underline">{m.colaborador.nome}</Link>
      <span className="block text-xs text-tinta-suave">
        {STATUS_MATRICULA[m.status].rotulo}
        {p.presenca && ` · ${p.presenca === "PRESENTE" ? "presente" : "ausente"}${p.nota != null ? ` · nota ${p.nota}` : ""}`}
        {(t.curso.exigePratica || t.curso.modalidade === "PRESENCIAL") && ` · prática ${pratica ? "validada" : "pendente"}`}
      </span>
    </span>
  );
}
