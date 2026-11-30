"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import type { Estado } from "@/components/formulario";
import { criarSessao } from "@/lib/sessao";
import { cadastrarCandidato } from "@/lib/servicos/selecao";

export async function cadastrarCandidatoAcao(_: Estado, f: FormData): Promise<Estado> {
  let usuarioId: string;
  try {
    const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const r = await cadastrarCandidato({
      nome: String(f.get("nome") ?? ""), cpf: String(f.get("cpf") ?? ""), telefone: String(f.get("telefone") ?? ""),
      email: String(f.get("email") ?? ""), senha: String(f.get("senha") ?? ""), confirma: String(f.get("confirma") ?? ""),
      aceite: (f.get("aceite") === "on") as true,
    }, ip);
    usuarioId = r.usuario.id;
  } catch (e) {
    if (e instanceof ZodError) return { erro: e.issues.map((i) => i.message).join(" ") };
    return { erro: (e as Error).message };
  }
  await criarSessao(usuarioId);
  redirect("/candidato?bemvindo=1");
}
