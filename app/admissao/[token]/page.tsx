import Link from "next/link";
import { CabecalhoPublico } from "@/components/marca";
import { EnvioAdmissao } from "@/components/envio-admissao";
import { Formulario } from "@/components/formulario";
import { Aviso, Progresso, Selo } from "@/components/ui";
import { db, schema } from "@/db";
import { and, desc, eq } from "drizzle-orm";
import { fmtData, fmtDataHora } from "@/lib/formato";
import { checklistAdmissao, SITUACAO_ADMISSAO, SITUACAO_ITEM, validarToken } from "@/lib/servicos/admissoes";
import { primeiroNomeDe } from "@/lib/servicos/mensagens";
import { aceitarAvisoAcao } from "./acoes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Minha admissão", robots: { index: false } };

const MOTIVOS = {
  VENCIDO: "Este link venceu.",
  REVOGADO: "Este link foi cancelado (provavelmente o RH enviou um link novo).",
  ENCERRADA: "Esta admissão já foi concluída ou cancelada.",
  INVALIDO: "Link não encontrado. Confira se copiou o endereço inteiro.",
};

export default async function MinhaAdmissao({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const v = await validarToken(token);
  if (!v.ok) {
    return (
      <>
        <CabecalhoPublico />
        <main className="mx-auto max-w-xl px-4 py-10">
          <h1 className="text-2xl font-semibold text-palla-azul-escuro">Não foi possível abrir</h1>
          <div className="mt-4"><Aviso tom="alerta">{MOTIVOS[v.motivo]}</Aviso></div>
          <p className="mt-4 text-[15px]">Fale com o RH da Palla Construções pelo WhatsApp e peça um link novo. Por segurança, cada link tem prazo e pode ser cancelado.</p>
          <p className="mt-6 text-sm"><Link href="/login" className="font-semibold text-palla-azul underline">Já sou funcionário: entrar no portal</Link></p>
        </main>
      </>
    );
  }
  const c = await checklistAdmissao(v.admissao.id);
  const exame = await db.query.examesAdmissionais.findFirst({
    where: and(eq(schema.examesAdmissionais.admissaoId, v.admissao.id), eq(schema.examesAdmissionais.situacao, "AGENDADO")),
    orderBy: desc(schema.examesAdmissionais.criadoEm),
  });
  const primeiro = primeiroNomeDe(v.pessoa.nome);
  return (
    <>
      <CabecalhoPublico />
      <main className="mx-auto max-w-xl px-4 py-8">
        <p className="text-sm font-semibold uppercase tracking-wider text-palla-vermelho">Admissão</p>
        <h1 className="mt-1 text-2xl font-semibold text-palla-azul-escuro">Olá, {primeiro}!</h1>
        <p className="mt-2 text-[15px] text-tinta-suave">Função: <b className="text-tinta">{c.admissao.funcao.nome}</b> · Situação: <Selo cor={SITUACAO_ADMISSAO[c.admissao.status].cor}>{SITUACAO_ADMISSAO[c.admissao.status].rotulo}</Selo></p>
        <p className="mt-1 text-xs text-tinta-suave">Este link vale até {fmtData(v.link.expiraEm)}. Não repasse para outras pessoas.</p>

        {!c.admissao.avisoAceitoEm ? (
          <div className="mt-6 rounded-xl border border-linha bg-white p-5">
            <h2 className="font-semibold">Antes de começar</h2>
            <p className="mt-2 text-sm">Os documentos que você enviar aqui ficam guardados com acesso restrito ao RH, só para a sua admissão e o registro como funcionário.</p>
            <Formulario acao={aceitarAvisoAcao.bind(null, token)} rotulo="Continuar">
              <label className="flex gap-3 rounded-lg bg-palla-azul-claro p-3 text-sm">
                <input type="checkbox" name="aceite" className="mt-1 h-4 w-4" required />
                <span>Li o <Link href="/aviso-privacidade" target="_blank" className="font-semibold text-palla-azul underline">aviso de privacidade</Link> e estou ciente de como meus dados serão tratados.</span>
              </label>
            </Formulario>
          </div>
        ) : (
          <>
            <div className="mt-6 rounded-xl border border-linha bg-white p-4">
              <Progresso valor={c.obrigatorios ? Math.round((c.enviados / c.obrigatorios) * 100) : 100} rotulo={`${c.enviados} de ${c.obrigatorios} documentos obrigatórios enviados`} />
              {c.correcoes > 0 && <p className="mt-2 text-sm font-medium text-palla-vermelho">{c.correcoes === 1 ? "1 documento precisa" : `${c.correcoes} documentos precisam`} ser enviado de novo.</p>}
            </div>
            {exame && (
              <div className="mt-4"><Aviso tom="info"><b>Exame admissional:</b> {fmtDataHora(exame.dataHora)} · {exame.clinica}{exame.endereco ? ` (${exame.endereco})` : ""}. Leve um documento com foto.</Aviso></div>
            )}
            <ol className="mt-5 space-y-3">
              {c.linhas.map((l) => (
                <li key={l.item.id} className="rounded-xl border border-linha bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold">{l.item.nome}{!l.item.obrigatorio && <span className="ml-1 text-xs font-normal text-tinta-suave">(se tiver)</span>}</p>
                      {l.item.orientacao && <p className="mt-0.5 text-sm text-tinta-suave">{l.item.orientacao}</p>}
                    </div>
                    <Selo cor={SITUACAO_ITEM[l.situacao].cor}>{SITUACAO_ITEM[l.situacao].rotulo}</Selo>
                  </div>
                  {l.situacao === "CORRECAO" && l.atual?.observacao && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-800"><b>O que corrigir:</b> {l.atual.observacao}</p>}
                  {l.situacao !== "APROVADO" && (
                    <EnvioAdmissao token={token} itemId={l.item.id} rotulo={l.situacao === "PENDENTE" ? "Enviar" : "Enviar de novo"} />
                  )}
                </li>
              ))}
            </ol>
            <p className="mt-6 text-sm text-tinta-suave">Dúvidas? Responda a mensagem do RH no WhatsApp.</p>
          </>
        )}
      </main>
    </>
  );
}
