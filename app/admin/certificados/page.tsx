import Link from "next/link";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";
import { Filtros } from "@/components/filtros";
import { Formulario } from "@/components/formulario";
import { Cartao, Entrada, Selo, Tabela, TituloPagina, Vazio } from "@/components/ui";
import { fmtData } from "@/lib/formato";
import { pode } from "@/lib/permissoes";
import { exigirEquipe } from "@/lib/sessao";
import { anexarViaAcao, cancelarCertificadoAcao, conferirViaAcao, reemitirCertificadoAcao } from "../acoes";
import { SITUACAO_ASSINATURA } from "@/lib/servicos/certificacao";
import { todosLegado } from "@/lib/servicos/legado";

export const metadata = { title: "Certificados" };

export default async function Certificados({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const a = await exigirEquipe("colaborador.ver");
  const f = await searchParams;
  const todos = await db.query.certificados.findMany({
    orderBy: desc(schema.certificados.emitidoEm), limit: 300,
    with: { matricula: { with: { colaborador: true } }, aprovadoPor: true },
  });
  const em60 = Date.now() + 60 * 86400_000;
  const lista = todos.filter((c) =>
    (!f.obra || c.matricula.colaborador.obraId === f.obra) &&
    (!f.funcao || c.matricula.colaborador.funcaoId === f.funcao) &&
    (!f.curso || c.matricula.cursoId === f.curso) &&
    (!f.busca || c.dadosSnapshot.colaboradorNome.toLowerCase().includes(f.busca.toLowerCase())) &&
    (!f.de || c.emitidoEm >= new Date(f.de)) && (!f.ate || c.emitidoEm <= new Date(`${f.ate}T23:59:59`)),
  );
  return (
    <>
      <TituloPagina titulo="Certificados e comprovantes" subtitulo="Fluxo: emitir → imprimir → colher as assinaturas → anexar a via assinada → conferência (outra pessoa) → validado. Cancelamentos e reemissões ficam registrados e aparecem na verificação pública." />
      <Filtros valores={f} campos={["busca", "obra", "funcao", "curso", "periodo"]} />
      <Cartao>
        {lista.length === 0 ? <Vazio>Nenhum certificado.</Vazio> : (
          <Tabela cabecalho={["Número", "Colaborador", "Curso", "Emissão", "Validade", "Situação", "Via assinada", ""]}>
            {lista.map((c) => {
              const venc = c.validoAte && c.validoAte < new Date();
              const prox = c.validoAte && !venc && +c.validoAte < em60;
              return (
                <tr key={c.id}>
                  <td className="px-5 py-2.5"><a href={`/api/certificados/${c.id}/pdf`} target="_blank" className="font-mono text-xs font-semibold text-palla-azul hover:underline">{c.numero}</a><span className="block text-xs text-tinta-suave">{c.tipo === "INTEGRAL" ? "Certificado" : "Comprovante de etapa"}</span></td>
                  <td className="px-5"><Link href={`/admin/colaboradores/${c.matricula.colaboradorId}`} className="hover:underline">{c.dadosSnapshot.colaboradorNome}</Link></td>
                  <td className="px-5 text-xs">{c.dadosSnapshot.cursoCodigo}</td>
                  <td className="px-5 text-xs">{fmtData(c.emitidoEm)}{c.aprovadoPor && <span className="block text-tinta-suave">{c.aprovadoPor.nome}</span>}</td>
                  <td className="px-5 text-xs">{c.validoAte ? fmtData(c.validoAte) : "—"}</td>
                  <td className="px-5">
                    {c.status !== "VALIDO" ? <Selo cor="vermelho">{c.status === "CANCELADO" ? "Cancelado" : "Substituído"}</Selo>
                      : venc ? <Selo cor="vermelho">Vencido</Selo> : prox ? <Selo cor="amarelo">Vence em breve</Selo> : <Selo cor="verde">Válido</Selo>}
                  </td>
                  <td className="px-5 text-xs">
                    {c.tipo !== "INTEGRAL" ? "—" : (
                      <>
                        <Selo cor={SITUACAO_ASSINATURA[c.assinaturaSituacao]?.cor ?? "cinza"}>{SITUACAO_ASSINATURA[c.assinaturaSituacao]?.rotulo ?? c.assinaturaSituacao}</Selo>
                        {c.assinadoDocumentoId && <a href={`/api/documentos/${c.assinadoDocumentoId}`} target="_blank" className="ml-1 font-semibold text-palla-azul hover:underline">abrir</a>}
                        {c.assinaturaMotivo && <span className="block text-red-700">Devolvida: {c.assinaturaMotivo}</span>}
                        {c.status === "VALIDO" && c.assinaturaSituacao === "AGUARDANDO_ASSINATURA" && (pode(a, "turma.gerir") || pode(a, "capacitacao.aprovar")) && (
                          <details><summary className="cursor-pointer font-semibold text-palla-azul">Anexar via assinada</summary>
                            <Formulario acao={anexarViaAcao.bind(null, c.id)} rotulo="Anexar" variante="secundario" className="mt-2 w-60 space-y-2"><input type="file" name="arquivo" multiple accept="image/jpeg,image/png,application/pdf" className="text-xs" required /></Formulario>
                          </details>
                        )}
                        {c.assinaturaSituacao === "EM_CONFERENCIA" && (pode(a, "capacitacao.aprovar") || pode(a, "documento.conferir")) && (
                          <details><summary className="cursor-pointer font-semibold text-palla-azul">Conferir</summary>
                            <Formulario acao={conferirViaAcao.bind(null, c.id)} rotulo="Registrar" className="mt-2 w-60 space-y-2">
                              <select name="decisao" className="w-full rounded-lg border border-linha px-2 py-1.5"><option value="validar">Validar</option><option value="devolver">Devolver</option></select>
                              <Entrada name="motivo" placeholder="Motivo (se devolver)" />
                            </Formulario>
                          </details>
                        )}
                      </>
                    )}
                  </td>
                  <td className="px-5">
                    {c.status === "VALIDO" && c.tipo === "INTEGRAL" && (pode(a, "certificado.cancelar") || pode(a, "capacitacao.aprovar")) && (
                      <details className="text-xs"><summary className="cursor-pointer font-semibold text-palla-azul">Retificar</summary>
                        <div className="mt-2 w-64 space-y-2">
                          {pode(a, "capacitacao.aprovar") && <Formulario acao={reemitirCertificadoAcao.bind(null, c.id)} rotulo="Reemitir" variante="secundario" className="space-y-2"><Entrada name="motivo" placeholder="Motivo da reemissão" required /></Formulario>}
                          {pode(a, "certificado.cancelar") && <Formulario acao={cancelarCertificadoAcao.bind(null, c.id)} rotulo="Cancelar" variante="perigo" className="space-y-2"><Entrada name="motivo" placeholder="Motivo do cancelamento" required /></Formulario>}
                        </div>
                      </details>
                    )}
                  </td>
                </tr>
              );
            })}
          </Tabela>
        )}
      </Cartao>
      <LegadoLista />
    </>
  );
}

async function LegadoLista() {
  const l = await todosLegado();
  if (!l.length) return null;
  return (
    <Cartao titulo={`Emitidos no sistema anterior — PALLA Certificados (${l.length})`} className="mt-5">
      <Tabela cabecalho={["Código", "Participante", "Treinamento", "Conclusão", "Situação"]}>
        {l.map((c) => (
          <tr key={c.id} className="hover:bg-slate-50">
            <td className="px-5 py-2.5 font-mono text-xs"><Link href={`/verificar/${c.codigo}`} target="_blank" className="text-palla-azul hover:underline">{c.codigo}</Link></td>
            <td className="px-5">{c.colaboradorId ? <Link href={`/admin/colaboradores/${c.colaboradorId}`} className="font-medium text-palla-azul hover:underline">{c.participante}</Link> : c.participante}</td>
            <td className="px-5">{c.cursoNome}</td>
            <td className="px-5">{c.dataConclusao ? fmtData(new Date(`${c.dataConclusao}T12:00:00`)) : "—"}</td>
            <td className="px-5"><Selo cor={c.status === "EMITIDO" ? "verde" : "vermelho"}>{c.status === "EMITIDO" ? "Válido" : c.status === "REVOGADO" ? "Revogado" : "Substituído"}</Selo></td>
          </tr>
        ))}
      </Tabela>
    </Cartao>
  );
}
