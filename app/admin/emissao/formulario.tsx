"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Formulario } from "@/components/formulario";
import { Campo, Cartao, Entrada, Selecao } from "@/components/ui";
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
  { id: "anuencia", rotulo: "Carta de anuência à contratante", ajuda: "Declaração da Palla à contratante, com a lista de treinamentos e certificados." },
  { id: "proficiencia", rotulo: "Certificado de proficiência do instrutor", ajuda: "Declara que o instrutor escolhido é proficiente nos cursos marcados." },
];

const hoje = () => new Date().toISOString().slice(0, 10);
const br = (iso: string) => iso.split("-").reverse().join("/");

export function FormEmissao({ colaboradores, cursos, instrutores, contratantes, podeCadastrarInstrutor }: {
  colaboradores: ColaboradorOpcao[]; cursos: CursoOpcao[]; instrutores: { id: string; nome: string; detalhe: string }[];
  contratantes: string[]; podeCadastrarInstrutor: boolean;
}) {
  const [colId, setColId] = useState("");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [docs, setDocs] = useState<string[]>(["certificado"]);
  const col = colaboradores.find((c) => c.id === colId);
  const filtrados = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return b ? cursos.filter((c) => `${c.codigo} ${c.titulo} ${c.norma}`.toLowerCase().includes(b)) : cursos;
  }, [busca, cursos]);
  const alternar = (lista: string[], id: string) => (lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id]);
  const semProva = marcados.filter((id) => !cursos.find((c) => c.id === id)?.questoes);
  const querCert = docs.includes("certificado");

  return (
    <Formulario acao={emitirLivreAcao} rotulo="Emitir e gerar documentos" className="grid gap-5 xl:grid-cols-[1fr_380px]">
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

        <Cartao titulo="3. Instrutor e realização">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Campo rotulo="Instrutor que ministrou" ajuda={podeCadastrarInstrutor ? undefined : "Para cadastrar outro instrutor, fale com a SST."}>
                <Selecao name="instrutorId" defaultValue={instrutores.length === 1 ? instrutores[0].id : ""}>
                  <option value="">Sem instrutor no certificado</option>
                  {instrutores.map((i) => <option key={i.id} value={i.id}>{i.nome}{i.detalhe ? ` — ${i.detalhe}` : ""}</option>)}
                </Selecao>
              </Campo>
              {podeCadastrarInstrutor && <Link href="/admin/sst/responsaveis" className="mt-1 inline-block text-xs font-semibold text-palla-azul">Cadastrar ou editar instrutores</Link>}
            </div>
            <Campo rotulo="Início"><Entrada type="date" name="dataInicio" defaultValue={hoje()} required={querCert} /></Campo>
            <Campo rotulo="Conclusão"><Entrada type="date" name="dataConclusao" defaultValue={hoje()} required={querCert} /></Campo>
            <Campo rotulo="Local de realização"><Entrada name="local" placeholder="Ex.: Obra GTIS Campus JK — São Paulo/SP" required={querCert} /></Campo>
            <Campo rotulo="Nota da avaliação (opcional)" ajuda="De 0 a 100. Aparece no verso do certificado."><Entrada name="nota" inputMode="decimal" placeholder="Ex.: 90" /></Campo>
          </div>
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
        <p className="text-xs text-tinta-suave">Ao concluir, abre a tela com o PDF único para imprimir. Cada emissão fica registrada na auditoria e aparece em Certificados.</p>
      </div>
    </Formulario>
  );
}
