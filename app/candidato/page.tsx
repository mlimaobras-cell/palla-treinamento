import { asc, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { Formulario } from "@/components/formulario";
import { Aviso, Cartao, Selo } from "@/components/ui";
import { fmtDataHora } from "@/lib/formato";
import { exigirCandidato } from "@/lib/sessao";
import { candidaturasDoCandidato, SITUACAO } from "@/lib/servicos/selecao";
import { desistirAcao, novaCandidaturaAcao, salvarCandidaturaAcao } from "./acoes";
import { FormularioCandidatura } from "./formulario";

export const dynamic = "force-dynamic";

const PROXIMO: Record<string, string> = {
  ENVIADA: "Recebemos sua candidatura. O RH vai analisar e falar com você pelo WhatsApp.",
  EM_AVALIACAO: "Sua candidatura está em avaliação pelo RH.",
  APROVADA: "Você foi aprovado para a admissão. O RH vai enviar pelo WhatsApp o link para a próxima etapa.",
  REPROVADA: "Desta vez não seguimos com a sua candidatura. Obrigado pelo interesse.",
  BANCO_TALENTOS: "Seu cadastro ficou no nosso banco de talentos para próximas vagas.",
  DESISTENTE: "Você encerrou esta candidatura.",
};

export default async function Candidato({ searchParams }: { searchParams: Promise<{ bemvindo?: string }> }) {
  const a = await exigirCandidato();
  const sp = await searchParams;
  const lista = await candidaturasDoCandidato(a);
  const atual = lista[0];
  const funcoes = await db.query.funcoes.findMany({ where: ne(schema.funcoes.codigo, "VISITANTE"), orderBy: asc(schema.funcoes.ordem), columns: { id: true, nome: true } });
  const encerrada = !atual || ["REPROVADA", "BANCO_TALENTOS", "DESISTENTE", "APROVADA"].includes(atual.status);

  return (
    <>
      <h1 className="titulo text-2xl font-semibold text-palla-azul-escuro">Minha candidatura</h1>
      {sp.bemvindo && <div className="mt-3"><Aviso tom="sucesso">Cadastro criado. Agora conte sobre você e responda ao questionário. Pode salvar e continuar depois.</Aviso></div>}

      {atual && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <Selo cor={SITUACAO[atual.status].cor}>{SITUACAO[atual.status].rotulo}</Selo>
          {atual.funcao && <span className="text-tinta-suave">{atual.funcao.nome}</span>}
        </div>
      )}

      {atual?.status === "RASCUNHO" ? (
        <div className="mt-5">
          <FormularioCandidatura
            acao={salvarCandidaturaAcao.bind(null, atual.id)}
            dados={atual} funcoes={funcoes}
            perguntas={atual.versao?.perguntas ?? []} instrucoes={atual.versao?.instrucoes ?? null}
            respostas={atual.respostas ?? {}} versao={atual.versao?.numero ?? null}
          />
        </div>
      ) : atual ? (
        <div className="mt-5 space-y-5">
          <Aviso tom={atual.status === "APROVADA" ? "sucesso" : "info"}>{PROXIMO[atual.status]}</Aviso>
          <Cartao titulo="O que você enviou">
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs uppercase text-tinta-suave">Função</dt><dd>{atual.funcao?.nome ?? "—"}</dd></div>
              <div><dt className="text-xs uppercase text-tinta-suave">Cidade</dt><dd>{atual.cidade} / {atual.uf}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs uppercase text-tinta-suave">Experiência</dt><dd className="whitespace-pre-line">{atual.experiencia}</dd></div>
              <div><dt className="text-xs uppercase text-tinta-suave">Disponibilidade</dt><dd>{atual.disponibilidade}</dd></div>
              <div><dt className="text-xs uppercase text-tinta-suave">Enviada em</dt><dd>{atual.enviadaEm ? fmtDataHora(atual.enviadaEm) : "—"}</dd></div>
            </dl>
          </Cartao>
          {["ENVIADA", "EM_AVALIACAO"].includes(atual.status) && (
            <details className="text-sm"><summary className="cursor-pointer text-tinta-suave">Quero desistir desta candidatura</summary>
              <Formulario acao={desistirAcao.bind(null, atual.id)} rotulo="Confirmar desistência" variante="perigo" className="mt-3"><span /></Formulario>
            </details>
          )}
        </div>
      ) : null}

      {atual && (
        <Cartao titulo="Histórico" className="mt-5">
          <ol className="space-y-3 text-sm">
            {atual.eventos.map((e) => (
              <li key={e.id} className="flex gap-3">
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-palla-azul" />
                <div><p className="font-medium">{SITUACAO[e.para]?.rotulo ?? ({ ADMISSAO_INICIADA: "Admissão iniciada", CONTRATADO: "Contratado" } as Record<string, string>)[e.para] ?? e.para}</p><p className="text-xs text-tinta-suave">{fmtDataHora(e.em)}{e.motivo && e.para !== "REPROVADA" ? ` · ${e.motivo}` : ""}</p></div>
              </li>
            ))}
          </ol>
        </Cartao>
      )}

      {encerrada && (
        <div className="mt-6"><Formulario acao={novaCandidaturaAcao} rotulo="Começar nova candidatura" variante="secundario"><span /></Formulario></div>
      )}
    </>
  );
}
