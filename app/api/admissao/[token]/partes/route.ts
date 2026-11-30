// Envio em partes pelo link de admissão: se a conexão cair, o celular pergunta o que já chegou e manda só o resto.
import { and, eq, like, lt } from "drizzle-orm";
import { db, schema } from "@/db";
import { validarToken } from "@/lib/servicos/admissoes";
import { chaveEnvio, TAMANHO_PARTE } from "@/lib/envio-partes";

const envioOk = (s: string | null) => !!s && /^[a-zA-Z0-9-]{8,64}$/.test(s);

async function contexto(req: Request, token: string) {
  const v = await validarToken(token);
  if (!v.ok) return { erro: new Response(JSON.stringify({ erro: "Link inválido, vencido ou revogado." }), { status: 403 }) };
  const envio = new URL(req.url).searchParams.get("envio");
  if (!envioOk(envio)) return { erro: new Response(JSON.stringify({ erro: "Envio inválido." }), { status: 400 }) };
  return { chave: chaveEnvio(v.admissao.id, envio!) };
}

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const c = await contexto(req, (await params).token);
  if ("erro" in c) return c.erro;
  const partes = await db.select({ indice: schema.envioPartes.indice }).from(schema.envioPartes).where(eq(schema.envioPartes.envioId, c.chave!));
  return Response.json({ recebidas: partes.map((p) => p.indice) });
}

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const c = await contexto(req, (await params).token);
  if ("erro" in c) return c.erro;
  const indice = Number(new URL(req.url).searchParams.get("indice"));
  if (!Number.isInteger(indice) || indice < 0 || indice > 40) return Response.json({ erro: "Parte inválida." }, { status: 400 });
  const bytes = Buffer.from(await req.arrayBuffer());
  if (!bytes.length || bytes.length > TAMANHO_PARTE + 1024) return Response.json({ erro: "Parte com tamanho inválido." }, { status: 400 });
  await db.insert(schema.envioPartes).values({ envioId: c.chave!, indice, bytes }).onConflictDoNothing();
  // limpeza de envios de admissão abandonados há mais de 2 dias
  await db.delete(schema.envioPartes).where(and(like(schema.envioPartes.envioId, "adm:%"), lt(schema.envioPartes.criadoEm, new Date(Date.now() - 2 * 864e5))));
  return Response.json({ ok: true });
}
