"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Formulario } from "@/components/formulario";
import { Campo, Cartao, Entrada, Selecao } from "@/components/ui";
import { MODALIDADE } from "@/lib/formato";
import { reduzirFoto } from "@/lib/reduzir-foto";
import { emitirLivreAcao } from "./acoes";

export type CursoOpcao = { id: string; codigo: string; titulo: string; norma: string; carga: number | null; questoes: number };
export type ColaboradorOpcao = {
  id: string; nome: string; funcao: string; obra: string; contratante: string;
  certificados: Record<string, { numero: string; validoAte: string | null }>;
};

const DOCS = [
  { id: "certificado", rotulo: "Certificado de cada curso", ajuda: "Emite um certificado novo por curso, com número, QR e código de verificação." },
  { id: "avaliacao", rotulo: "Avaliação para impressão", ajuda: "Prova escrita com o nome do colaborador já preenchido." },
  { id: "gabarito", rotulo: "Gabarito da avaliação", ajuda: "Folha separada para o instrutor corrigir." },
  { id: "anuencia", rotulo: "Carta de anuência à contratante", ajuda: "Declaração da Palla à contratante. Só entram cursos com certificado válido (emitido agora ou antes)." },
  { id: "proficiencia", rotulo: "Certificado de proficiência do instrutor", ajuda: "Declara que o instrutor escolhido é proficiente nos cursos marcados." },
];

const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const MAX_ENVIO = 4 * 1024 * 1024; // limite de envio da hospedagem (Netlify), com folga
const br = (iso: string) => iso.split("-").reverse().join("/");

export function FormEmissao({ colaboradores, cursos, instrutores, contratantes, podeCadastrarInstrutor }: {
  colaboradores: ColaboradorOpcao[]; cursos: CursoOpcao[]; instrutores: { id: string; nome: string; detalhe: string }[];
  contratantes: string[]; podeCadastrarInstrutor: boolean;
}) {
  const [colId, setColId] = useState("");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [docs, setDocs] = useState<string[]>(["certificado"]);
  const [arquivo, setArquivo] = useState<{ texto: string; erro?: boolean } | null>(null);
  const col = colaboradores.find((c) => c.id === colId);
  const filtrados = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return b ? cursos.filter((c) => `${c.codigo} ${c.titulo} ${c.norma}`.toLowerCase().includes(b)) : cursos;
  }, [busca, cursos]);
  const alternar = (lista: string[], id: string) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);
  const semProva = marcados.filter((id) => !cursos.find((c) => c.id === id)?.questoes);
  const querCert = docs.includes("certificado");

  /** Reduz as fotos no aparelho e confere o tamanho total antes de deixar enviar. */
  async function prepararComprovante(entrada: HTMLInputElement) {
    const lista = Array.from(entrada.files ?? []);
    setArquivo(null);
    if (!lista.length) return;
    try {
      const prontos = new DataTransfer();
      for (const f of lista) {
        prontos.items.add(f.type === "application/pdf" ? f : new File([await reduzirFoto(f)], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
      }
      const total = Array.from(prontos.files).reduce((s, f) => s + f.size, 0);
      if (total > MAX_ENVIO) throw new Error("Os arquivos passam de 4 MB. Envie menos páginas ou um PDF menor.");
      entrada.files = prontos.files;
      setArquivo({ texto: `${lista.length} arquivo(s) pronto(s) para envio.` });
    } catch (e) {
      entrada.value = "";
      setArquivo({ texto: (e as Error).message, erro: true });
    }
  }

  return (
    <Formulario acao={emitirLivreAcao} rotulo="Emitir e gerar documentos" manterCampos className="grid gap-5 xl:grid-cols-[1fr_380px]">
      <div className="space-y-5">
        <Cartao titulo="1. Colaborador">
          <Campo rotulo="Quem fez o treinamento">
            <Selecao name="colaboradorId" value={colId} onChange={(e) => setColId(e.target.value)} required>
              <option value="">Selecione…</option>
              {colaboradores.map((c) => <option key={c.id} value={c.id}>{c.nome}{c.funcao ? ` — ${c.funcao}` : ""}</option>)}
            </Selecao>
          </Campo>
          {col && <p className="mt-2 text-xs text-tinta-suave">{[col.funcao, col.obra, col.contratante].filter(Boolean).join(" · ") || "Sem obra vinculada"}</p>}
        </Cartao>

        <Cartao titulo={`2. Cursos${marcados.length ? ` (${marcados.length} marcados)` : ""}`} acao={marcados.length ? <button type="button" onClick={() => setMarcados([])} className="text-xs font-semibold text-palla-azul">Limpar</button> : undefined}>
          <Entrada placeholder="Filtrar por código, nome ou NR…" value={busca} onChange={(e) => setBusca(e.target.value)} className="mb-3" />
          <ul className="max-h-[440px] divide-y divide-linha overflow-y-auto rounded-lg border border-linha">
            {filtrados.map((c) => {
              const atual = col?.certificados[c.id];
              return (
                <li key={c.id}>
                  <label className={`flex cursor-pointer items-start gap-3 px-3 py-2.5 text-sm hover:bg-slate-50 ${marcados.includes(c.id) ? "bg-palla-azul-claro/60" : ""}`}>
                    <input type="checkbox" name="cursoIds" value={c.id} checked={marcados.includes(c.id)} onChange={() => setMarcados((m) => alternar(m, c.id))} className="mt-1" />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{c.codigo} · {c.titulo}</span>
                      <span className="block text-xs text-tinta-suave">
                        {c.norma}{c.carga != null ? ` · ${String(c.carga).replace(".", ",")} h` : ""}{c.questoes ? ` · ${c.questoes} questões` : " · sem avaliação cadastrada"}
                      </span>
                      {atual && <span className="block text-xs text-amber-800">Já tem o certificado {atual.numero}{atual.validoAte ? `, válido até ${br(atual.validoAte)}` : ""}. Emitir de novo substitui o anterior.</span>}
                    </span>
                  </label>
                </li>
              );
            })}
            {filtrados.length === 0 && <li className="px-3 py-4 text-sm text-tinta-suave">Nenhum curso com esse filtro.</li>}
          </ul>
        </Cartao>

        <Cartao titulo="3. Treinamento realmente dado">
          {querCert && <p className="mb-3 text-sm text-tinta-suave">Registre como o treinamento aconteceu. Estes dados saem no certificado e ficam na auditoria.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Campo rotulo="Instrutor que ministrou" ajuda={podeCadastrarInstrutor ? undefined : "Para cadastrar outro instrutor, fale com a SST."}>
                <Selecao name="instrutorId" required={querCert} defaultValue={instrutores.length === 1 ? instrutores[0].id : ""}>
                  <option value="">Selecione…</option>
                  {instrutores.map((i) => <option key={i.id} value={i.id}>{i.nome}{i.detalhe ? ` — ${i.detalhe}` : ""}</option>)}
                </Selecao>
              </Campo>
              {podeCadastrarInstrutor && <Link href="/admin/sst/responsaveis" className="mt-1 inline-block text-xs font-semibold text-palla-azul">Cadastrar ou editar instrutores</Link>}
            </div>
            <Campo rotulo="Início"><Entrada type="date" name="dataInicio" max={querCert ? hoje() : undefined} required={querCert} /></Campo>
            <Campo rotulo="Conclusão"><Entrada type="date" name="dataConclusao" max={querCert ? hoje() : undefined} required={querCert} /></Campo>
            <Campo rotulo="Local de realização"><Entrada name="local" placeholder="Ex.: Obra GTIS Campus JK — São Paulo/SP" required={querCert} /></Campo>
            {querCert && (
              <>
                <Campo rotulo="Como foi dado"><Selecao name="modalidade" defaultValue="PRESENCIAL">{Object.entries(MODALIDADE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Selecao></Campo>
                <Campo rotulo="Nota da avaliação (opcional)" ajuda="De 0 a 100. Aparece no verso do certificado."><Entrada name="nota" inputMode="decimal" placeholder="Ex.: 90" /></Campo>
              </>
            )}
          </div>
          {querCert && (
            <>
              <fieldset className="mt-5 border-t border-linha pt-4">
                <legend className="sr-only">Carga horária dada</legend>
                <p className="mb-2 text-sm font-medium">Carga horária dada em cada curso</p>
                {marcados.length === 0 ? <p className="text-xs text-tinta-suave">Marque os cursos no passo 2.</p> : (
                  <ul className="space-y-2">
                    {marcados.map((id) => cursos.find((c) => c.id === id)).filter((c) => c !== undefined).map((c) => (
                      <li key={c.id}>
                        <label className="flex items-center justify-between gap-3 text-sm">
                          <span>{c.codigo} · {c.titulo}{c.carga != null && <span className="block text-xs text-tinta-suave">mínimo do curso: {String(c.carga).replace(".", ",")} h</span>}</span>
                          <span className="flex items-center gap-2"><Entrada name={`carga_${c.id}`} inputMode="decimal" required className="w-20 text-right" /> h</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </fieldset>
              <div className="mt-5 grid gap-4 border-t border-linha pt-4 sm:grid-cols-2">
                <Campo rotulo="Comprovante">
                  <Selecao name="comprovanteTipo" defaultValue="" required>
                    <option value="" disabled>Selecione…</option>
                    <option value="LISTA_PRESENCA">Lista de presença assinada</option>
                    <option value="AVALIACAO_ASSINADA">Avaliação assinada</option>
                  </Selecao>
                </Campo>
                <Campo rotulo="Arquivo do comprovante" ajuda="Fotos (JPG/PNG) ou PDF, até 4 MB no total. Fica na ficha do colaborador, só para a equipe.">
                  <input type="file" name="comprovante" multiple accept="image/jpeg,image/png,application/pdf" className="text-sm" required onChange={(e) => prepararComprovante(e.currentTarget)} />
                </Campo>
                {arquivo && <p role="status" className={`text-xs sm:col-span-2 ${arquivo.erro ? "text-red-700" : "text-tinta-suave"}`}>{arquivo.texto}</p>}
              </div>
            </>
          )}
        </Cartao>
      </div>

      <div className="space-y-5">
        <Cartao titulo="4. Documentos">
          <div className="space-y-3">
            {DOCS.map((d) => (
              <label key={d.id} className="flex cursor-pointer items-start gap-3 text-sm">
                <input type="checkbox" name="docs" value={d.id} checked={docs.includes(d.id)} onChange={() => setDocs((x) => alternar(x, d.id))} className="mt-1" />
                <span><span className="font-medium">{d.rotulo}</span><span className="block text-xs text-tinta-suave">{d.ajuda}</span></span>
              </label>
            ))}
          </div>
          {(docs.includes("avaliacao") || docs.includes("gabarito")) && semProva.length > 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{semProva.length} curso(s) marcado(s) não têm questões cadastradas e ficarão sem avaliação.</p>
          )}
        </Cartao>

        {docs.includes("anuencia") && (
          <Cartao titulo="Carta de anuência">
            <div className="space-y-3">
              <Campo rotulo="Destinatário (contratante)">
                <Entrada name="destinatario" list="contratantes" key={`d-${colId}`} defaultValue={col?.contratante ?? ""} placeholder="Ex.: Racional Engenharia" />
              </Campo>
              <datalist id="contratantes">{contratantes.map((c) => <option key={c} value={c} />)}</datalist>
              <Campo rotulo="Obra (referência)"><Entrada name="obra" key={`o-${colId}`} defaultValue={col?.obra ?? ""} /></Campo>
            </div>
          </Cartao>
        )}
        <p className="text-xs text-tinta-suave">Ao concluir, abre a tela com o PDF único para imprimir. Cada emissão fica registrada na auditoria, com o comprovante, e aparece em Certificados.</p>
      </div>
    </Formulario>
  );
}
