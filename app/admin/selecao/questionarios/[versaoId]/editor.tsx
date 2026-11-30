"use client";
import { useState, useTransition } from "react";
import type { Pergunta } from "@/db/schema";
import type { Estado } from "@/components/formulario";
import { Aviso } from "@/components/ui";

const TIPOS: Record<Pergunta["tipo"], string> = { UNICA: "Escolha única", MULTIPLA: "Múltipla escolha", SIM_NAO: "Sim / não", TEXTO: "Resposta aberta" };
const campo = "w-full rounded-lg border border-linha bg-white px-3 py-2 text-sm";
const novoId = () => Math.random().toString(36).slice(2, 9);

export function EditorQuestionario({ inicial, instrucoesIniciais, salvar }: {
  inicial: Pergunta[]; instrucoesIniciais: string;
  salvar: (d: { instrucoes: string; perguntas: Pergunta[] }) => Promise<Estado>;
}) {
  const [ps, setPs] = useState<Pergunta[]>(inicial);
  const [instrucoes, setInstrucoes] = useState(instrucoesIniciais);
  const [estado, setEstado] = useState<Estado>(null);
  const [pendente, start] = useTransition();
  const muda = (i: number, m: Partial<Pergunta>) => setPs((l) => l.map((p, k) => (k === i ? { ...p, ...m } : p)));
  const mudaOp = (i: number, j: number, m: Partial<Pergunta["opcoes"][number]>) =>
    setPs((l) => l.map((p, k) => (k === i ? { ...p, opcoes: p.opcoes.map((o, z) => (z === j ? { ...o, ...m } : o)) } : p)));
  const add = () => setPs((l) => [...l, { id: novoId(), texto: "", tipo: "UNICA", obrigatoria: true, peso: 1, opcoes: [{ id: novoId(), texto: "", pontos: 1, elimina: false }, { id: novoId(), texto: "", pontos: 0, elimina: false }] }]);
  const mover = (i: number, d: number) => setPs((l) => { const n = [...l]; const [x] = n.splice(i, 1); n.splice(Math.max(0, Math.min(n.length, i + d)), 0, x); return n; });

  return (
    <div className="space-y-4">
      <label className="block"><span className="mb-1 block text-sm font-medium">Instruções para o candidato</span>
        <textarea value={instrucoes} onChange={(e) => setInstrucoes(e.target.value)} rows={2} className={campo} /></label>
      {ps.map((p, i) => (
        <div key={p.id} className="rounded-2xl border border-linha bg-white p-4 shadow-cartao">
          <div className="flex items-start gap-2">
            <span className="titulo mt-2 text-sm font-semibold text-tinta-suave">{i + 1}</span>
            <textarea value={p.texto} onChange={(e) => muda(i, { texto: e.target.value })} rows={2} placeholder="Texto da pergunta" className={campo} />
            <div className="flex flex-col gap-1">
              <button type="button" onClick={() => mover(i, -1)} className="rounded border border-linha px-2 text-xs" aria-label="Subir">▲</button>
              <button type="button" onClick={() => mover(i, 1)} className="rounded border border-linha px-2 text-xs" aria-label="Descer">▼</button>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
            <select value={p.tipo} onChange={(e) => {
              const tipo = e.target.value as Pergunta["tipo"];
              muda(i, { tipo, opcoes: tipo === "TEXTO" ? [] : tipo === "SIM_NAO" ? [{ id: novoId(), texto: "Sim", pontos: 1, elimina: false }, { id: novoId(), texto: "Não", pontos: 0, elimina: false }] : p.opcoes.length ? p.opcoes : [{ id: novoId(), texto: "", pontos: 1, elimina: false }, { id: novoId(), texto: "", pontos: 0, elimina: false }] });
            }} className="rounded-lg border border-linha px-2 py-1.5">{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={p.obrigatoria} onChange={(e) => muda(i, { obrigatoria: e.target.checked })} />Obrigatória</label>
            {p.tipo !== "TEXTO" && <label className="flex items-center gap-1.5">Peso <input type="number" min={0} max={10} value={p.peso} onChange={(e) => muda(i, { peso: Number(e.target.value) })} className="w-16 rounded border border-linha px-2 py-1" /></label>}
            <button type="button" onClick={() => setPs((l) => l.filter((_, k) => k !== i))} className="ml-auto text-xs font-medium text-palla-vermelho">Remover pergunta</button>
          </div>
          {p.tipo !== "TEXTO" && (
            <div className="mt-3 space-y-1.5">
              <div className="grid grid-cols-[1fr_5rem_6rem_2rem] gap-2 text-xs text-tinta-suave"><span>Opção</span><span>Pontos</span><span>Eliminatória</span><span /></div>
              {p.opcoes.map((o, j) => (
                <div key={o.id} className="grid grid-cols-[1fr_5rem_6rem_2rem] items-center gap-2">
                  <input value={o.texto} onChange={(e) => mudaOp(i, j, { texto: e.target.value })} className={campo} />
                  <input type="number" min={-10} max={10} value={o.pontos} onChange={(e) => mudaOp(i, j, { pontos: Number(e.target.value) })} className={campo} />
                  <label className="flex justify-center"><input type="checkbox" checked={o.elimina} onChange={(e) => mudaOp(i, j, { elimina: e.target.checked })} /></label>
                  <button type="button" onClick={() => muda(i, { opcoes: p.opcoes.filter((_, z) => z !== j) })} className="text-palla-vermelho" aria-label="Remover opção">×</button>
                </div>
              ))}
              {p.tipo !== "SIM_NAO" && <button type="button" onClick={() => muda(i, { opcoes: [...p.opcoes, { id: novoId(), texto: "", pontos: 0, elimina: false }] })} className="text-xs font-semibold text-palla-azul">+ opção</button>}
            </div>
          )}
        </div>
      ))}
      <button type="button" onClick={add} className="w-full rounded-2xl border-2 border-dashed border-linha py-3 text-sm font-semibold text-palla-azul hover:border-palla-azul">+ Adicionar pergunta</button>
      {estado?.erro && <Aviso tom="erro">{estado.erro}</Aviso>}
      {estado?.ok && <Aviso tom="sucesso">{estado.ok}</Aviso>}
      <button type="button" disabled={pendente} onClick={() => start(async () => setEstado(await salvar({ instrucoes, perguntas: ps })))}
        className="min-h-11 rounded-lg bg-palla-azul px-5 text-sm font-semibold text-white disabled:opacity-60">{pendente ? "Salvando…" : "Salvar rascunho"}</button>
    </div>
  );
}
