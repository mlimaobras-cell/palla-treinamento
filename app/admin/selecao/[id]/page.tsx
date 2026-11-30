import { notFound } from "next/navigation";
import { Formulario } from "@/components/formulario";
import { Aviso, Campo, Cartao, Selecao, Selo, TituloPagina } from "@/components/ui";
import { mascararCpf } from "@/lib/cripto";
import { fmtDataHora } from "@/lib/formato";
import { pode } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { fichaCandidatura, SITUACAO, transicoesRh } from "@/lib/servicos/selecao";
import { decidirAcao } from "../acoes";

export const dynamic = "force-dynamic";

export default async function FichaCandidato({ params }: { params: Promise<{ id: string }> }) {
  const a = await exigirEquipe("selecao.ver");
  const { id } = await params;
  const c = await fichaCandidatura(a, id).catch(() => null);
  if (!c) notFound();
  const perguntas = c.versao?.perguntas ?? [];
  const resp = c.respostas ?? {};
  const opcoes = transicoesRh(c.status);
  const whats = c.pessoa.telefone ? `https://wa.me/55${c.pessoa.telefone.replace(/\D/g, "").replace(/^55/, "")}` : null;
  return (
    <>
      <TituloPagina titulo={c.pessoa.nome} subtitulo={`${c.funcao?.nome ?? "Função não informada"} · ${c.cidade ?? "—"}/${c.uf ?? ""} · CPF ${mascararCpf(c.pessoa.cpfFinal ?? "")}`}
        acao={<Selo cor={SITUACAO[c.status].cor}>{SITUACAO[c.status].rotulo}</Selo>} />
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          <Cartao titulo="Dados da candidatura">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs uppercase text-tinta-suave">WhatsApp</dt><dd>{c.pessoa.telefone ?? "—"} {whats && <a href={whats} target="_blank" className="ml-1 font-medium text-palla-azul hover:underline">abrir</a>}</dd></div>
              <div><dt className="text-xs uppercase text-tinta-suave">E-mail</dt><dd>{c.pessoa.email ?? "—"}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs uppercase text-tinta-suave">Experiência</dt><dd className="whitespace-pre-line">{c.experiencia}</dd></div>
              <div><dt className="text-xs uppercase text-tinta-suave">Disponibilidade</dt><dd>{c.disponibilidade}</dd></div>
              <div><dt className="text-xs uppercase text-tinta-suave">Qualificações</dt><dd>{c.qualificacoes ?? "—"}</dd></div>
              <div><dt className="text-xs uppercase text-tinta-suave">Aviso de privacidade</dt><dd>{c.avisoPrivacidadeVersao} · {c.avisoAceitoEm ? fmtDataHora(c.avisoAceitoEm) : "—"}</dd></div>
              <div><dt className="text-xs uppercase text-tinta-suave">Enviada em</dt><dd>{c.enviadaEm ? fmtDataHora(c.enviadaEm) : "—"}</dd></div>
            </dl>
          </Cartao>
          <Cartao titulo={c.versao ? `Questionário — ${c.versao.questionario.titulo}, versão ${c.versao.numero}` : "Questionário"}>
            {!perguntas.length ? <p className="text-sm text-tinta-suave">Sem questionário para esta função quando o candidato respondeu.</p> : (
              <>
                <p className="mb-4 text-sm">Nota de apoio: <b className="tabular-nums">{c.nota ?? "—"}</b> de 100{c.eliminatoria && <> · <Selo cor="vermelho">marcou resposta eliminatória</Selo></>}</p>
                <ol className="space-y-4 text-sm">
                  {perguntas.map((p, i) => {
                    const r = ([] as string[]).concat(resp[p.id] ?? []);
                    return (
                      <li key={p.id}>
                        <p className="font-medium">{i + 1}. {p.texto}</p>
                        {p.tipo === "TEXTO" ? <p className="mt-1 whitespace-pre-line text-tinta-suave">{r[0] || "—"}</p> : (
                          <ul className="mt-1 space-y-0.5">
                            {p.opcoes.map((o) => r.includes(o.id) && (
                              <li key={o.id} className="flex items-center gap-2">→ {o.texto} <span className="text-xs text-tinta-suave">({o.pontos} pt × peso {p.peso})</span>{o.elimina && <Selo cor="vermelho">eliminatória</Selo>}</li>
                            ))}
                            {!r.length && <li className="text-tinta-suave">sem resposta</li>}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </Cartao>
        </div>
        <div className="space-y-5">
          {pode(a, "selecao.decidir") && opcoes.length > 0 && (
            <Cartao titulo="Decisão do RH">
              <Formulario acao={decidirAcao.bind(null, c.id)} rotulo="Registrar">
                <Campo rotulo="Nova situação"><Selecao name="para" required>{opcoes.map((o) => <option key={o} value={o}>{SITUACAO[o].rotulo}</option>)}</Selecao></Campo>
                <Campo rotulo="Motivo" ajuda="Obrigatório para aprovar, reprovar ou mandar ao banco de talentos. Fica no histórico."><textarea name="motivo" rows={3} className="w-full rounded-lg border border-linha px-3 py-2 text-sm" /></Campo>
              </Formulario>
            </Cartao>
          )}
          {c.status === "APROVADA" && <Aviso tom="sucesso">Aprovado para admissão. A admissão (link, documentos, ASO e contratação) entra na Etapa 2.</Aviso>}
          <Cartao titulo="Histórico">
            <ol className="space-y-3 text-sm">
              {c.eventos.map((e) => (
                <li key={e.id}>
                  <p className="font-medium">{e.de ? `${SITUACAO[e.de]?.rotulo ?? e.de} → ` : ""}{SITUACAO[e.para]?.rotulo ?? e.para}</p>
                  <p className="text-xs text-tinta-suave">{fmtDataHora(e.em)} · {e.porNome}</p>
                  {e.motivo && <p className="text-xs">{e.motivo}</p>}
                </li>
              ))}
            </ol>
          </Cartao>
        </div>
      </div>
    </>
  );
}
