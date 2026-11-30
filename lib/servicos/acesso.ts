// Identificação no login: e-mail OU CPF. O CPF é procurado pelo hash (nunca em claro), na pessoa e no vínculo.
import { eq, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { cpfValido, hashCpf, somenteDigitos } from "@/lib/cripto";

export async function usuarioPorLogin(login: string) {
  const t = login.trim().toLowerCase();
  if (t.includes("@")) return db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, t) });
  const cpf = somenteDigitos(t);
  if (!cpfValido(cpf)) return undefined;
  const h = hashCpf(cpf);
  const pessoa = await db.query.pessoas.findFirst({ where: eq(schema.pessoas.cpfHash, h) });
  const colab = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.cpfHash, h) });
  if (!pessoa && !colab) return undefined;
  const conds = [];
  if (colab) conds.push(eq(schema.usuarios.colaboradorId, colab.id));
  if (pessoa) conds.push(eq(schema.usuarios.pessoaId, pessoa.id));
  const us = await db.query.usuarios.findMany({ where: or(...conds) });
  // um CPF pode ter conta de candidato e depois de colaborador: vale a de colaborador ativa
  return us.find((u) => u.ativo && u.perfil === "COLABORADOR") ?? us.find((u) => u.ativo) ?? us[0];
}

/**
 * Cria o acesso de um colaborador que ainda não tem conta (ex.: importado do sistema anterior).
 * Sem e-mail, ele entra com o CPF. A senha é definida pela pessoa no link de 48 h que o RH envia.
 */
export async function criarAcessoColaborador(ator: import("@/lib/permissoes").Ator, colaboradorId: string) {
  if (!["ADMIN", "RH", "SST"].includes(ator.perfil)) throw new Error("Sem permissão para criar acesso.");
  const c = await db.query.colaboradores.findFirst({ where: eq(schema.colaboradores.id, colaboradorId) });
  if (!c) throw new Error("Colaborador não encontrado.");
  const ja = await db.query.usuarios.findFirst({ where: eq(schema.usuarios.colaboradorId, colaboradorId) });
  if (ja) return ja;
  const emailLivre = c.email && !(await db.query.usuarios.findFirst({ where: eq(schema.usuarios.email, c.email.toLowerCase()) })) ? c.email.toLowerCase() : null;
  const { default: bcrypt } = await import("bcryptjs");
  const { randomBytes } = await import("node:crypto");
  const [u] = await db.insert(schema.usuarios).values({
    nome: c.nome, email: emailLivre, perfil: "COLABORADOR", colaboradorId: c.id, pessoaId: c.pessoaId,
    senhaHash: await bcrypt.hash(randomBytes(24).toString("base64url"), 10),
  }).returning();
  const { auditar } = await import("@/lib/auditoria");
  await auditar(ator, "usuario.acesso_criado", "colaborador", c.id, { login: emailLivre ? "email" : "CPF" });
  return u;
}
