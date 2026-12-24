"use client";
import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Aviso, Botao } from "./ui";

export type Estado = { erro?: string; ok?: string } | null;

function Enviar({ rotulo, variante, pendente }: { rotulo: string; variante?: "primario" | "secundario" | "perigo"; pendente?: boolean }) {
  const status = useFormStatus();
  const pending = pendente || status.pending;
  return <Botao type="submit" variante={variante} disabled={pending}>{pending ? "Enviando…" : rotulo}</Botao>;
}

/** Formulário ligado a uma server action que devolve { erro } ou { ok }. */
export function Formulario({
  acao, children, rotulo = "Salvar", variante, className = "space-y-4", limparAoConcluir = false, semBotao = false, manterCampos = false,
}: {
  acao: (estado: Estado, dados: FormData) => Promise<Estado>;
  children: ReactNode; rotulo?: string; variante?: "primario" | "secundario" | "perigo"; className?: string;
  limparAoConcluir?: boolean; semBotao?: boolean;
  /** Mantém o que foi digitado quando a ação devolve erro (o padrão do React é limpar o formulário após cada envio). */
  manterCampos?: boolean;
}) {
  const [estado, executar, pendente] = useActionState(acao, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado?.ok && limparAoConcluir) ref.current?.reset();
  }, [estado, limparAoConcluir]);
  return (
    <form
      ref={ref} className={className} action={manterCampos ? undefined : executar}
      onSubmit={manterCampos ? (e) => { e.preventDefault(); const dados = new FormData(e.currentTarget); startTransition(() => executar(dados)); } : undefined}
    >
      {children}
      {estado?.erro && <Aviso tom="erro">{estado.erro}</Aviso>}
      {estado?.ok && <Aviso tom="sucesso">{estado.ok}</Aviso>}
      {!semBotao && <div><Enviar rotulo={rotulo} variante={variante} pendente={manterCampos && pendente} /></div>}
    </form>
  );
}

export { Enviar };
