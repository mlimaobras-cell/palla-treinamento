import { abrirMensagem } from "@/lib/servicos/mensagens";
import { obterAtor } from "@/lib/sessao";

/** Marca "WhatsApp aberto" e abre a conversa com a mensagem pronta. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const a = await obterAtor();
  if (!a) return new Response("Não autenticado", { status: 401 });
  try {
    return Response.redirect(await abrirMensagem(a, (await params).id), 302);
  } catch (e) {
    return new Response((e as Error).message, { status: 403 });
  }
}
