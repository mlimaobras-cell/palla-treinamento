import { asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { enviarDocumentoAdmissao, validarToken } from "@/lib/servicos/admissoes";
import { chaveEnvio } from "@/lib/envio-partes";

const corpo = z.object({
  itemId: z.string().min(1),
  arquivos: z.array(z.object({
    envio: z.string().regex(/^[a-zA-Z0-9-]{8,64}$/), partes: z.number().int().min(1).max(41),
    tipo: z.enum(["image/jpeg", "image/png", "application/pdf"]), nome: z.string().max(200),
  })).min(1).max(10),
});

/** Junta as partes recebidas de cada arquivo, converte tudo num PDF e registra a nova versão do item. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const v = await validarToken((await params).token);
  if (!v.ok) return Response.json({ erro: "Link inválido, vencido ou revogado. Fale com o RH." }, { status: 403 });
  const p = corpo.safeParse(await req.json().catch(() => null));
  if (!p.success) return Response.json({ erro: "Envio inválido." }, { status: 400 });
  const chaves = p.data.arquivos.map((a) => chaveEnvio(v.admissao.id, a.envio));
  try {
    const partesArquivos = [];
    for (const [i, a] of p.data.arquivos.entries()) {
      const partes = await db.query.envioPartes.findMany({ where: eq(schema.envioPartes.envioId, chaves[i]), orderBy: asc(schema.envioPartes.indice) });
      if (partes.length !== a.partes) return Response.json({ erro: `O arquivo ${a.nome} ainda não chegou inteiro. Toque em Enviar de novo.`, faltando: true }, { status: 409 });
      partesArquivos.push({ tipo: a.tipo, bytes: Buffer.concat(partes.map((x) => x.bytes)) });
    }
    const doc = await enviarDocumentoAdmissao({ tipo: "LINK", admissaoId: v.admissao.id }, p.data.itemId, partesArquivos, p.data.arquivos.map((a) => a.nome).join(", "));
    await db.delete(schema.envioPartes).where(inArray(schema.envioPartes.envioId, chaves));
    return Response.json({ ok: true, documentoId: doc.id });
  } catch (e) {
    return Response.json({ erro: (e as Error).message }, { status: 400 });
  }
}
