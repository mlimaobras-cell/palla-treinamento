import Link from "next/link";
import { notFound } from "next/navigation";
import { Formulario } from "@/components/formulario";
import { AreaTexto, Aviso, Campo, Cartao, Entrada, Selecao, Selo, TituloPagina } from "@/components/ui";
import { fmtData, fmtDataHora } from "@/lib/formato";
import { pode } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { ESCOPO, serieCentral, SITUACAO_REVISAO } from "@/lib/servicos/central";
import { anexarAcao, conferenciaAcao, decidirRevisaoAcao, novaRevisaoAcao } from "../acoes";

export const dynamic = "force-dynamic";

export default async function Documento({ params }: { params: Promise<{ serieId: string }> }) {
  const a = await exigirEquipe("documento.central");
  const { serieId } = await params;
  const s = await serieCentral(a, serieId);
  if (!s) notFound();
  const base = s.vigente ?? s.revisoes[0];
  const gerir = pode(a, "documento.gerir");
  const link = `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/admin/documentos/${serieId}`;
  const whats = `https://wa.me/?text=${encodeURIComponent(`${base.titulo} (rev. ${base.revisao}) — abra pelo portal da Palla (precisa entrar com seu login): ${link}`)}`;
  return (
    <>
      <TituloPagina titulo={base.titulo ?? "Documento"} subtitulo={`${s.categoria.nome} · ${ESCOPO[base.escopo ?? ""]}${base.obra ? ` · ${base.obra.nome}` : base.unidade ? ` · ${base.unidade.nome}` : ""}${base.setor ? ` · ${base.setor}` : ""}`}
        acao={<a href={whats} target="_blank" rel="noopener" className="rounded-lg bg-[#1f8f4e] px-3 py-2 text-sm font-semibold text-white">Compartilhar no WhatsApp</a>} />
      <p className="-mt-3 mb-4 text-sm"><Link href="/admin/documentos" className="font-medium text-palla-azul hover:underline">← Documentos</Link> · O link compartilhado só abre com login e com acesso à obra e à categoria.</p>
      {s.categoria.sensivel && <div className="mb-4"><Aviso tom="alerta">Categoria sensível: cada abertura e download fica registrado na auditoria.</Aviso></div>}
      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
        <div className="space-y-5">
          {s.vigente ? (
            <Cartao titulo={`Vigente: revisão ${s.vigente.revisao}`} acao={s.vigente.arquivoPath && <a href={`/api/documentos/${s.vigente.id}`} target="_blank" className="text-sm font-semibold text-palla-azul hover:underline">Abrir / baixar</a>}>
              <dl className="grid gap-3 text-sm sm:grid-cols-3">
                {[["Emissão", fmtData(s.vigente.emitidoEm)], ["Próxima revisão", fmtData(s.vigente.proximaRevisao)], ["Vencimento", fmtData(s.vigente.validoAte)],
                  ["Aprovada por", `${s.revisoes.find((r) => r.id === s.vigente!.id)?.aprovadoPorNome ?? "—"} em ${fmtDataHora(s.vigente.aprovadoEm)}`],
                  ["Conferência", s.vigente.status === "CONFERIDO" ? `${s.revisoes.find((r) => r.id === s.vigente!.id)?.conferidoPorNome ?? "—"} em ${fmtDataHora(s.vigente.conferidoEm)}` : "não registrada"],
                ].map(([k, v]) => <div key={k}><dt className="text-xs uppercase text-tinta-suave">{k}</dt><dd>{v || "—"}</dd></div>)}
              </dl>
              {s.vigente.observacao && <p className="mt-3 text-sm">{s.vigente.observacao}</p>}
            </Cartao>
          ) : <Aviso tom="info">Ainda não há versão vigente: a primeira revisão precisa ser aprovada.</Aviso>}
          <Cartao titulo="Revisões e anexos">
            <ol className="space-y-3 text-sm">
              {s.revisoes.map((r) => (
                <li key={r.id} className={`rounded-lg border p-3 ${r.situacaoRevisao === "VIGENTE" ? "border-emerald-300 bg-emerald-50/50" : "border-linha"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">Revisão {r.revisao} <Selo cor={SITUACAO_REVISAO[r.situacaoRevisao ?? ""]?.cor ?? "cinza"}>{SITUACAO_REVISAO[r.situacaoRevisao ?? ""]?.rotulo ?? r.situacaoRevisao}</Selo></span>
                    {r.arquivoPath && <a href={`/api/documentos/${r.id}`} target="_blank" className="text-xs font-semibold text-palla-azul hover:underline">abrir</a>}
                  </div>
                  <p className="text-xs text-tinta-suave">Enviada por {r.enviadoPorNome ?? "—"} em {fmtDataHora(r.enviadoEm)}{r.aprovadoEm && ` · aprovada por ${r.aprovadoPorNome} em ${fmtDataHora(r.aprovadoEm)}`}{r.situacaoRevisao === "DEVOLVIDA" && r.observacao && ` · devolvida: ${r.observacao}`}</p>
                  {r.anexos.length > 0 && <ul className="mt-1 text-xs">{r.anexos.map((x) => <li key={x.id}>{x.papelAnexo === "ASSINADA" ? "✍ " : "📎 "}<a href={`/api/documentos/${x.id}`} target="_blank" className="text-palla-azul hover:underline">{x.descricao}</a> · {fmtDataHora(x.enviadoEm)}</li>)}</ul>}
                  {gerir && r.situacaoRevisao === "EM_REVISAO" && (
                    <Formulario acao={decidirRevisaoAcao.bind(null, r.id)} rotulo="Registrar decisão" className="mt-2 flex flex-wrap items-end gap-2">
                      <Selecao name="decisao" defaultValue="aprovar" className="w-auto"><option value="aprovar">Aprovar (vira vigente)</option><option value="devolver">Devolver</option></Selecao>
                      <Entrada name="motivo" placeholder="Motivo (se devolver)" className="min-w-[200px] flex-1" />
                    </Formulario>
                  )}
                  {(pode(a, "documento.conferir") || gerir) && r.situacaoRevisao === "VIGENTE" && r.status !== "CONFERIDO" && (
                    <Formulario acao={conferenciaAcao.bind(null, r.id)} rotulo="Registrar conferência" variante="secundario" className="mt-2">{null}</Formulario>
                  )}
                </li>
              ))}
            </ol>
          </Cartao>
        </div>
        {gerir && (
          <div className="space-y-5">
            {!s.emRevisao && (
              <Cartao titulo="Enviar nova revisão">
                <Formulario acao={novaRevisaoAcao.bind(null, serieId)} rotulo="Enviar para aprovação">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Campo rotulo="Revisão"><Entrada name="revisao" required placeholder={`depois de ${base.revisao}`} /></Campo>
                    <Campo rotulo="Data de emissão"><Entrada name="emitidoEm" type="date" /></Campo>
                    <Campo rotulo="Próxima revisão"><Entrada name="proximaRevisao" type="date" /></Campo>
                    <Campo rotulo="Vencimento"><Entrada name="validoAte" type="date" /></Campo>
                  </div>
                  <Campo rotulo="O que mudou"><AreaTexto name="observacao" rows={2} /></Campo>
                  <Campo rotulo="PDF (ou fotos)"><input type="file" name="arquivo" multiple accept="application/pdf,image/jpeg,image/png" className="text-sm" required /></Campo>
                  <p className="text-xs text-tinta-suave">{s.categoria.aprovadorDiferente ? "A aprovação precisa ser feita por outra pessoa." : "Pode ser aprovada por quem enviou."} A vigente continua valendo até lá.</p>
                </Formulario>
              </Cartao>
            )}
            <Cartao titulo="Anexar">
              <Formulario acao={anexarAcao.bind(null, (s.emRevisao ?? base).id)} rotulo="Anexar">
                <Campo rotulo="Tipo"><Selecao name="papel"><option value="ASSINADA">Versão assinada</option><option value="ANEXO">Anexo complementar</option></Selecao></Campo>
                <Campo rotulo="Descrição"><Entrada name="descricao" placeholder="Ex.: lista de presença do DDS" /></Campo>
                <Campo rotulo="Arquivo"><input type="file" name="arquivo" multiple accept="application/pdf,image/jpeg,image/png" className="text-sm" required /></Campo>
                <p className="text-xs text-tinta-suave">Vai para a revisão {(s.emRevisao ?? base).revisao}.</p>
              </Formulario>
            </Cartao>
          </div>
        )}
      </div>
    </>
  );
}
