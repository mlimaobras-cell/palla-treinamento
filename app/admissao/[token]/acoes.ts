"use server";
import { revalidatePath } from "next/cache";
import type { Estado } from "@/components/formulario";
import { aceitarAviso, validarToken } from "@/lib/servicos/admissoes";

export async function aceitarAvisoAcao(token: string, _: Estado, f: FormData): Promise<Estado> {
  const v = await validarToken(token);
  if (!v.ok) return { erro: "Este link não vale mais. Fale com o RH da Palla." };
  if (f.get("aceite") !== "on") return { erro: "Marque que leu o aviso de privacidade." };
  await aceitarAviso(v.admissao.id);
  revalidatePath(`/admissao/${token}`);
  return { ok: "Pronto. Agora envie os documentos." };
}
