import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { MensagensWhatsapp } from "@/components/mensagens-whatsapp";
import { AreaTexto, Aviso, Campo, Cartao, Entrada, Progresso, Selecao, Selo, TituloPagina } from "@/components/ui";
import { mascararCpf } from "@/lib/cripto";
import { fmtData, fmtDataHora } from "@/lib/formato";
import { exigirEquipe } from "@/lib/sessao";
import { checklistAdmissao, fichaAdmissao, SITUACAO_ADMISSAO, SITUACAO_ITEM, TIPOS_CONTRATACAO } from "@/lib/servicos/admissoes";
import { mensagensDoContexto } from "@/lib/servicos/mensagens";
import {
  agendarExameAcao, cancelarAcao, conferirAcao, confirmarMensagemAcao, contratarAcao, enviarPelaEquipeAcao, reemitirLinkAcao, registrarAsoAcao, revogarLinkAcao,
} from "../acoes";

export const dynamic = "force-dynamic";
const EXAME: Record<string, string> = { AGENDADO: "Agendado", REALIZADO: "Realizado", NAO_COMPARECEU: "Não compareceu", CANCELADO: "Cancelado" };

export default async function FichaAdmissao({ params }: { params: Promise<{ id: string }> }) {
  const a = await exigirEquipe("admissao.gerir");
  const { id } = await params;
  const ad = await fichaAdmissao(a, id).catch(() => null);
  if (!ad) notFound();
  const [c, msgs, funcoes, obras, lideres] = await Promise.all([
    checklistAdmissao(id), mensagensDoContexto("ADMISSAO", id),
    db.query.funcoes.findMany({ orderBy: asc(schema.funcoes.ordem) }),
    db.query.obras.findMany({ where: eq(schema.obras.ativa, true), orderBy: asc(schema.obras.nome) }),
    db.query.usuarios.findMany({ where: inArray(schema.usuarios.perfil, ["GESTOR_OBRA", "ADMIN"]), orderBy: asc(schema.usuarios.nome) }),
  ]);
  const aberta = !["CONTRATADO", "CANCELADA"].includes(ad.status);
  const agora = new Date();
  const linkAtual = ad.links.find((l) => !l.revogadoEm);
  const exameAgendado = ad.exames.find((e) => e.situacao === "AGENDADO");
  return (
    <>
      <TituloPagina titulo={ad.pessoa.nome}
        subtitulo={`${ad.funcao.nome} · ${ad.obra?.nome ?? "obra a definir"} · ${TIPOS_CONTRATACAO[ad.tipoContratacao] ?? ad.tipoContratacao} · CPF ${mascararCpf(ad.pessoa.cpfFinal ?? "")}`}
        acao={<Selo cor={SITUACAO_ADMISSAO[ad.status].cor}>{SITUACAO_ADMISSAO[ad.status].rotulo}</Selo>} />
      {ad.candidatura && <p className="-mt-3 mb-4 text-sm"><Link href={`/admin/selecao/${ad.candidatura.id}`} className="font-medium text-palla-azul hover:underline">Ver candidatura e histórico da seleção</Link></p>}
      {ad.colaborador && <div className="mb-4"><Aviso tom="sucesso">Contratado em {fmtData(ad.dataRegistro)} · matrícula {ad.matriculaRh}. <Link href={`/admin/colaboradores/${ad.colaborador.id}`} className="font-semibold underline">Abrir ficha do funcionário</Link></Aviso></div>}
      {ad.status === "CANCELADA" && <div className="mb-4"><Aviso tom="alerta">Admissão cancelada: {ad.motivoCancelamento}</Aviso></div>}

      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          <Cartao titulo="Documentos">
            <Progresso valor={c.obrigatorios ? Math.round((c.aprovados / c.obrigatorios) * 100) : 100} rotulo={`${c.aprovados} de ${c.obrigatorios} obrigatórios aprovados · ${c.enviados} enviados`} />
            {!ad.avisoAceitoEm && aberta && <p className="mt-2 text-sm text-tinta-suave">O candidato ainda não abriu o link (aceite do aviso de privacidade pendente).</p>}
            <ul className="mt-4 divide-y divide-linha">
              {c.linhas.map((l) => (
                <li key={l.item.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{l.item.nome}{!l.item.obrigatorio && <span className="ml-1 text-xs font-normal text-tinta-suave">(opcional)</span>}{l.item.sensivel && <Selo cor="vermelho">sensível</Selo>}</p>
                    <Selo cor={SITUACAO_ITEM[l.situacao].cor}>{SITUACAO_ITEM[l.situacao].rotulo}</Selo>
                  </div>
                  {l.versoes.length > 0 && (
                    <ol className="mt-1 space-y-0.5 text-xs text-tinta-suave">
                      {l.versoes.map((v, i) => (
                        <li key={v.id}>
                          <a href={`/api/documentos/${v.id}`} target="_blank" className="font-medium text-palla-azul hover:underline">versão {l.versoes.length - i}</a>
                          {" "}· {fmtDataHora(v.enviadoEm)} · {v.status === "CONFERIDO" ? "aprovada" : v.status === "REJEITADO" ? `correção: ${v.observacao}` : "aguardando conferência"}
                          {v.status !== "PENDENTE_CONFERENCIA" && v.conferidoEm && ` (${fmtDataHora(v.conferidoEm)})`}
                        </li>
                      ))}
                    </ol>
                  )}
                  {aberta && l.situacao === "RECEBIDO" && l.atual && (
                    <Formulario acao={conferirAcao.bind(null, l.atual.id)} rotulo="Registrar conferência" className="mt-2 flex flex-wrap items-end gap-2">
                      <Selecao name="decisao" defaultValue="aprovar" className="w-auto"><option value="aprovar">Aprovar</option><option value="corrigir">Solicitar correção</option></Selecao>
                      <Entrada name="motivo" placeholder="Motivo da correção (o candidato vê)" className="min-w-[220px] flex-1" />
                    </Formulario>
                  )}
                </li>
              ))}
            </ul>
            {aberta && (
              <details className="mt-3 rounded-lg border border-linha p-3 text-sm">
                <summary className="cursor-pointer font-medium">O RH recebeu um documento em mãos? Registrar pela equipe</summary>
                <Formulario acao={enviarPelaEquipeAcao.bind(null, id)} rotulo="Registrar documento" className="mt-3 space-y-3">
                  <Campo rotulo="Documento"><Selecao name="itemId">{c.linhas.map((l) => <option key={l.item.id} value={l.item.id}>{l.item.nome}</option>)}</Selecao></Campo>
                  <Campo rotulo="Arquivo(s)" ajuda="Fotos JPG/PNG ou PDF; vários arquivos viram um único PDF."><input type="file" name="arquivo" multiple accept="image/jpeg,image/png,application/pdf" className="text-sm" /></Campo>
                </Formulario>
              </details>
            )}
          </Cartao>

          <Cartao titulo="Exame admissional e ASO">
            <p className="mb-3 text-xs text-tinta-suave">Do exame, o sistema guarda só o ASO (apto/inapto e data). Laudos e exames complementares não devem ser anexados. O ASO é visível apenas para RH e SST; a liderança vê só "apto para a função: sim/não".</p>
            {ad.exames.length > 0 && (
              <ul className="mb-4 space-y-2 text-sm">
                {ad.exames.map((e) => (
                  <li key={e.id} className="rounded-lg border border-linha p-3">
                    <p><b>{fmtDataHora(e.dataHora)}</b> · {e.clinica}{e.endereco ? ` (${e.endereco})` : ""} · {EXAME[e.situacao] ?? e.situacao}{e.resultado && <> · ASO <Selo cor={e.resultado === "APTO" ? "verde" : "vermelho"}>{e.resultado === "APTO" ? "Apto" : "Inapto"}</Selo> de {fmtData(e.asoEmitidoEm)}</>}</p>
                    {e.asoDocumentoId && ad.asos.find((x) => x.id === e.asoDocumentoId)?.arquivoPath && <a href={`/api/documentos/${e.asoDocumentoId}`} target="_blank" className="text-xs font-medium text-palla-azul hover:underline">abrir ASO</a>}
                  </li>
                ))}
              </ul>
            )}
            {aberta && exameAgendado && (
              <div className="mb-4 rounded-lg bg-slate-50 p-3">
                <p className="mb-2 text-sm font-semibold">Registrar o ASO</p>
                <Formulario acao={registrarAsoAcao.bind(null, exameAgendado.id)} rotulo="Registrar ASO" className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Campo rotulo="Conclusão"><Selecao name="resultado" required defaultValue=""><option value="" disabled>Escolha</option><option value="APTO">Apto</option><option value="INAPTO">Inapto</option></Selecao></Campo>
                    <Campo rotulo="Data do ASO"><Entrada name="emitidoEm" type="date" required /></Campo>
                    <Campo rotulo="Próximo periódico" ajuda="Opcional: sem data, usa o PCMSO."><Entrada name="proximoExame" type="date" /></Campo>
                  </div>
                  <Campo rotulo="Arquivo do ASO (opcional)"><input type="file" name="arquivo" accept="image/jpeg,image/png,application/pdf" className="text-sm" /></Campo>
                </Formulario>
              </div>
            )}
            {aberta && ad.status !== "APTO" && (
              <details className="rounded-lg border border-linha p-3 text-sm" open={!ad.exames.length && ["EM_CONFERENCIA"].includes(ad.status)}>
                <summary className="cursor-pointer font-medium">{exameAgendado ? "Reagendar exame" : "Agendar exame"}</summary>
                <Formulario acao={agendarExameAcao.bind(null, id)} rotulo="Agendar e preparar mensagem" className="mt-3 space-y-3">
                  <Campo rotulo="Clínica"><Entrada name="clinica" required /></Campo>
                  <Campo rotulo="Endereço"><Entrada name="endereco" /></Campo>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo rotulo="Data"><Entrada name="data" type="date" required /></Campo>
                    <Campo rotulo="Horário"><Entrada name="hora" type="time" defaultValue="08:00" /></Campo>
                  </div>
                </Formulario>
              </details>
            )}
          </Cartao>

          {ad.status === "APTO" && (
            <Cartao titulo="Contratação">
              <p className="mb-3 text-sm text-tinta-suave">Cria (ou vincula) um único cadastro de funcionário, a alocação inicial e o cronograma de treinamentos pela matriz. Pode clicar mais de uma vez: nada é duplicado.</p>
              {c.aprovados < c.obrigatorios && <div className="mb-3"><Aviso tom="alerta">Ainda há documentos obrigatórios sem aprovação.</Aviso></div>}
              <Formulario acao={contratarAcao.bind(null, id)} rotulo="Confirmar contratação">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Campo rotulo="Data efetiva de registro"><Entrada name="dataRegistro" type="date" required /></Campo>
                  <Campo rotulo="Matrícula"><Entrada name="matriculaRh" required /></Campo>
                  <Campo rotulo="Função"><Selecao name="funcaoId" defaultValue={ad.funcaoId}>{funcoes.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</Selecao></Campo>
                  <Campo rotulo="Obra"><Selecao name="obraId" defaultValue={ad.obraId ?? ""} required><option value="" disabled>Escolha</option>{obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}</Selecao></Campo>
                  <Campo rotulo="Liderança responsável"><Selecao name="liderId" defaultValue=""><option value="">Gestor da obra</option>{lideres.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</Selecao></Campo>
                </div>
              </Formulario>
            </Cartao>
          )}
        </div>

        <div className="space-y-5">
          <Cartao titulo="Link do candidato">
            {linkAtual ? (
              <div className="text-sm">
                <p>Link {linkAtual.expiraEm < agora ? <Selo cor="vermelho">vencido</Selo> : <Selo cor="verde">ativo</Selo>} · vale até {fmtDataHora(linkAtual.expiraEm)}</p>
                <p className="text-xs text-tinta-suave">Gerado {fmtDataHora(linkAtual.criadoEm)} · último acesso {linkAtual.ultimoAcessoEm ? fmtDataHora(linkAtual.ultimoAcessoEm) : "nunca"}</p>
                {aberta && (
                  <details className="mt-2"><summary className="cursor-pointer text-xs font-medium text-palla-vermelho">Cancelar este link</summary>
                    <Formulario acao={revogarLinkAcao.bind(null, linkAtual.id)} rotulo="Cancelar link" variante="perigo" className="mt-2 space-y-2">
                      <Entrada name="motivo" placeholder="Motivo (ex.: enviado para número errado)" required />
                    </Formulario>
                  </details>
                )}
              </div>
            ) : <p className="text-sm text-tinta-suave">Nenhum link ativo.</p>}
            {aberta && (
              <Formulario acao={reemitirLinkAcao.bind(null, id)} rotulo={linkAtual ? "Gerar link novo" : "Gerar link"} variante="secundario" className="mt-3 flex items-end gap-2">
                <Campo rotulo="Prazo (dias)"><Entrada name="validadeDias" type="number" min={1} max={30} defaultValue={7} className="w-24" /></Campo>
              </Formulario>
            )}
            {ad.links.length > 1 && (
              <details className="mt-3 text-xs"><summary className="cursor-pointer text-tinta-suave">Links anteriores ({ad.links.length - 1})</summary>
                <ul className="mt-1 space-y-1">{ad.links.filter((l) => l.revogadoEm).map((l) => <li key={l.id}>{fmtDataHora(l.criadoEm)} → cancelado {fmtDataHora(l.revogadoEm)}: {l.motivoRevogacao}</li>)}</ul>
              </details>
            )}
          </Cartao>
          <Cartao titulo="WhatsApp">
            <p className="mb-3 text-xs text-tinta-suave">A mensagem leva só o link do portal, nunca documentos ou dados pessoais. Depois de enviar no WhatsApp, toque em "Já enviei".</p>
            <MensagensWhatsapp mensagens={msgs} confirmar={confirmarMensagemAcao} />
          </Cartao>
          <Cartao titulo="Histórico">
            <ol className="space-y-3 text-sm">
              {ad.eventos.map((e) => (
                <li key={e.id}>
                  <p className="font-medium">{e.de ? `${SITUACAO_ADMISSAO[e.de as keyof typeof SITUACAO_ADMISSAO]?.rotulo ?? e.de} → ` : ""}{SITUACAO_ADMISSAO[e.para as keyof typeof SITUACAO_ADMISSAO]?.rotulo ?? e.para}</p>
                  <p className="text-xs text-tinta-suave">{fmtDataHora(e.em)} · {e.porNome}</p>
                  {e.motivo && <p className="text-xs">{e.motivo}</p>}
                </li>
              ))}
            </ol>
          </Cartao>
          {aberta && (
            <details className="rounded-2xl border border-linha bg-white p-4 text-sm">
              <summary className="cursor-pointer font-medium text-palla-vermelho">Cancelar admissão</summary>
              <Formulario acao={cancelarAcao.bind(null, id)} rotulo="Cancelar admissão" variante="perigo" className="mt-3 space-y-2">
                <AreaTexto name="motivo" rows={2} placeholder="Motivo (ex.: candidato desistiu)" required />
              </Formulario>
            </details>
          )}
        </div>
      </div>
    </>
  );
}
