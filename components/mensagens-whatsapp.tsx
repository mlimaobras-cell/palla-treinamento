import { Formulario } from "@/components/formulario";
import { Selo } from "@/components/ui";
import { fmtDataHora } from "@/lib/formato";
import { SITUACAO_MENSAGEM } from "@/lib/servicos/mensagens";
import type { schema } from "@/db";
import type { Estado } from "@/components/formulario";

type Msg = typeof schema.mensagens.$inferSelect;

/** Histórico de mensagens de um contexto com os dois passos manuais do wa.me: abrir o WhatsApp e confirmar o envio. */
export function MensagensWhatsapp({ mensagens, confirmar }: { mensagens: Msg[]; confirmar: (id: string, e: Estado, f: FormData) => Promise<Estado> }) {
  if (!mensagens.length) return <p className="text-sm text-tinta-suave">Nenhuma mensagem ainda.</p>;
  return (
    <ul className="space-y-3">
      {mensagens.map((m) => (
        <li key={m.id} className="rounded-lg border border-linha p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">{m.modeloCodigo?.replaceAll("_", " ").toLowerCase() ?? "mensagem"}</span>
            <Selo cor={SITUACAO_MENSAGEM[m.status].cor}>{SITUACAO_MENSAGEM[m.status].rotulo}</Selo>
          </div>
          <p className="mt-1 whitespace-pre-line text-xs text-tinta-suave">{m.texto}</p>
          <p className="mt-1 text-xs text-tinta-suave">
            Criada {fmtDataHora(m.criadoEm)} por {m.criadoPorNome}
            {m.abertaEm && ` · aberta ${fmtDataHora(m.abertaEm)}`}
            {m.confirmadaEm && ` · confirmada ${fmtDataHora(m.confirmadaEm)} por ${m.confirmadaPorNome}`}
          </p>
          {m.status !== "CONFIRMADA" && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <a href={`/api/mensagens/${m.id}/abrir`} target="_blank" rel="noopener" className="rounded-lg bg-[#1f8f4e] px-3 py-2 text-sm font-semibold text-white">Abrir no WhatsApp</a>
              <Formulario acao={confirmar.bind(null, m.id)} rotulo="Já enviei" variante="secundario" className="">{null}</Formulario>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
