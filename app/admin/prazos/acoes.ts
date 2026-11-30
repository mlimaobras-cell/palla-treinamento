"use server";
import type { Estado } from "@/components/formulario";
import { executar, txt } from "@/lib/acao";
import { exigirEquipe } from "@/lib/sessao";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { fmtData } from "@/lib/formato";
import { gerarAlertas, resolverAlerta, salvarJanelas } from "@/lib/servicos/alertas";
import { prepararMensagem } from "@/lib/servicos/mensagens";

export async function resolverAlertaAcao(id: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe("prazo.ver");
  return executar(async () => { await resolverAlerta(a, id); return "Marcado como resolvido."; }, ["/admin/prazos"]);
}

export async function avisarAlertaAcao(id: string, _: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe("colaborador.cadastrar");
  return executar(async () => {
    const al = await db.query.alertas.findFirst({ where: eq(schema.alertas.id, id) });
    if (!al?.colaboradorId) throw new Error("Este alerta não é de um funcionário.");
    const c = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, al.colaboradorId) });
    const oque = al.titulo.replace(/ — .*$/, "");
    await prepararMensagem(a, { modelo: "AVISO_VENCIMENTO", contextoTipo: "COLABORADOR", contextoId: al.colaboradorId, telefone: c?.telefone, nome: c?.nome ?? "", vars: { curso: oque, data: fmtData(al.venceEm), link: `${(process.env.APP_URL ?? "").replace(/\/$/, "")}/colaborador` } });
    return "Mensagem pronta na ficha do funcionário (Acesso à plataforma → WhatsApp).";
  }, ["/admin/prazos"]);
}

export async function janelasAcao(_: Estado, f: FormData): Promise<Estado> {
  const a = await exigirEquipe();
  return executar(async () => `Janelas salvas: ${(await salvarJanelas(a, txt(f, "janelas").split(/[,;\s]+/).filter(Boolean).map(Number))).join(", ")} dias.`, ["/admin/prazos"]);
}

export async function rodarAlertasAcao(_: Estado, _f: FormData): Promise<Estado> {
  const a = await exigirEquipe();
  if (a.perfil !== "ADMIN") return { erro: "Só o administrador." };
  return executar(async () => { const r = await gerarAlertas(); return `${r.novos} alerta(s) novo(s); ${r.emails} e-mail(s) enviado(s)${r.motivoSemEmail ? ` (${r.motivoSemEmail})` : ""}.`; }, ["/admin/prazos"]);
}
