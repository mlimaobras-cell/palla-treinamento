import { atualizarVencidos } from "@/lib/servicos/certificacao";
import { gerarAlertas } from "@/lib/servicos/alertas";

/** Rotina diária (chamada pela função agendada do Netlify). Protegida por ROTINA_SECRET. */
export async function POST(req: Request) {
  const segredo = process.env.ROTINA_SECRET;
  if (!segredo || req.headers.get("authorization") !== `Bearer ${segredo}`) return new Response("Não autorizado", { status: 401 });
  const vencidas = await atualizarVencidos();
  const r = await gerarAlertas();
  return Response.json({ vencidas, ...r });
}
