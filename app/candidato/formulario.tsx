"use client";
import { useActionState, useRef } from "react";
import type { Pergunta } from "@/db/schema";
import type { Estado } from "@/components/formulario";
import { Aviso } from "@/components/ui";

type Dados = { funcaoId: string | null; cidade: string | null; uf: string | null; experiencia: string | null; disponibilidade: string | null; qualificacoes: string | null };
const campo = "w-full rounded-lg border border-linha bg-white px-3 py-2.5 text-[15px] outline-none focus:border-palla-azul focus:ring-2 focus:ring-palla-azul/15";

export function FormularioCandidatura({ acao, dados, funcoes, perguntas, instrucoes, respostas, versao }: {
  acao: (e: Estado, f: FormData) => Promise<Estado>;
  dados: Dados; funcoes: { id: string; nome: string }[];
  perguntas: Pergunta[]; instrucoes: string | null; respostas: Record<string, string | string[]>; versao: number | null;
}) {
  const [estado, executar, pendente] = useActionState(acao, null);
  const ref = useRef<HTMLFormElement>(null);
  const marcado = (pid: string, oid: string) => ([] as string[]).concat(respostas[pid] ?? []).includes(oid);
  return (
    <form ref={ref} action={executar} className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-linha bg-white p-5 shadow-cartao">
        <h2 className="titulo text-lg font-semibold text-palla-azul-escuro">1. Sobre você</h2>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Função pretendida</span>
          <select name="funcaoId" defaultValue={dados.funcaoId ?? ""} className={campo}
            onChange={() => ref.current?.requestSubmit()}>
            <option value="">Escolha</option>
            {funcoes.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
          </select>
          <span className="mt-1 block text-xs text-tinta-suave">Ao trocar a função, o rascunho é salvo e o questionário da função aparece abaixo.</span>
        </label>
        <div className="grid grid-cols-[1fr_5rem] gap-3">
          <label className="block"><span className="mb-1 block text-sm font-medium">Cidade onde mora</span><input name="cidade" defaultValue={dados.cidade ?? ""} className={campo} /></label>
          <label className="block"><span className="mb-1 block text-sm font-medium">UF</span><input name="uf" maxLength={2} defaultValue={dados.uf ?? ""} className={`${campo} uppercase`} /></label>
        </div>
        <label className="block"><span className="mb-1 block text-sm font-medium">Experiência</span><textarea name="experiencia" rows={3} defaultValue={dados.experiencia ?? ""} placeholder="Onde trabalhou, quanto tempo, o que fazia" className={campo} /></label>
        <label className="block"><span className="mb-1 block text-sm font-medium">Disponibilidade</span><input name="disponibilidade" defaultValue={dados.disponibilidade ?? ""} placeholder="Ex.: imediata; viagens e alojamento ok" className={campo} /></label>
        <label className="block"><span className="mb-1 block text-sm font-medium">Qualificações e cursos (opcional)</span><textarea name="qualificacoes" rows={2} defaultValue={dados.qualificacoes ?? ""} placeholder="Ex.: NR-35, NR-18, curso de soldagem" className={campo} /></label>
      </section>

      <section className="space-y-5 rounded-2xl border border-linha bg-white p-5 shadow-cartao">
        <h2 className="titulo text-lg font-semibold text-palla-azul-escuro">2. Questionário{versao ? <span className="ml-2 text-xs font-normal text-tinta-suave">versão {versao}</span> : null}</h2>
        {!dados.funcaoId ? <p className="text-sm text-tinta-suave">Escolha a função para ver as perguntas.</p>
          : !perguntas.length ? <p className="text-sm text-tinta-suave">Esta função ainda não tem questionário. Pode enviar só com os dados acima.</p>
          : (
            <>
              {instrucoes && <p className="text-sm text-tinta-suave">{instrucoes}</p>}
              {perguntas.map((p, i) => (
                <fieldset key={p.id} className="space-y-2">
                  <legend className="text-[15px] font-medium">{i + 1}. {p.texto}{p.obrigatoria && <span className="text-palla-vermelho"> *</span>}</legend>
                  {p.tipo === "MULTIPLA" && <input type="hidden" name="multi" value={p.id} />}
                  {p.tipo === "TEXTO"
                    ? <textarea name={`r_${p.id}`} rows={2} defaultValue={String(respostas[p.id] ?? "")} className={campo} />
                    : p.opcoes.map((o) => (
                      <label key={o.id} className="flex min-h-11 items-center gap-3 rounded-lg border border-linha px-3 py-2 text-[15px] has-[:checked]:border-palla-azul has-[:checked]:bg-palla-azul-claro">
                        <input type={p.tipo === "MULTIPLA" ? "checkbox" : "radio"} name={`r_${p.id}`} value={o.id} defaultChecked={marcado(p.id, o.id)} className="h-4 w-4" />
                        {o.texto}
                      </label>
                    ))}
                </fieldset>
              ))}
            </>
          )}
      </section>

      {estado?.erro && <Aviso tom="erro">{estado.erro}</Aviso>}
      {estado?.ok && <Aviso tom="sucesso">{estado.ok}</Aviso>}
      <div className="sticky bottom-3 flex gap-2 rounded-2xl border border-linha bg-white/95 p-2 shadow-cartao backdrop-blur">
        <button type="submit" name="enviar" value="0" disabled={pendente} className="min-h-12 flex-1 rounded-xl border border-linha bg-white text-sm font-semibold text-palla-azul-escuro disabled:opacity-60">Salvar rascunho</button>
        <button type="submit" name="enviar" value="1" disabled={pendente} className="min-h-12 flex-1 rounded-xl bg-palla-azul text-sm font-semibold text-white disabled:opacity-60">{pendente ? "Salvando…" : "Enviar candidatura"}</button>
      </div>
    </form>
  );
}
