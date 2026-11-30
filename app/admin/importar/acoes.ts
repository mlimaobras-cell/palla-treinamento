"use server";
import { executar } from "@/lib/acao";
import { exigirEquipe } from "@/lib/sessao";
import { importarModelosAdmissao, importarPallaCertificados } from "@/lib/servicos/legado";

export async function acaoMigrarLegado() {
  return executar(async () => {
    const a = await exigirEquipe("colaborador.cadastrar");
    const r = await importarPallaCertificados(a);
    const partes = [
      `${r.colaboradoresNovos.length} colaborador(es) trazido(s)`,
      `${r.colaboradoresExistentes} já estavam no portal`,
      `${r.certificadosNovos} certificado(s) importado(s)`,
      r.crachasLegados ? `${r.crachasLegados} crachá(s) antigo(s) reconhecido(s)` : "",
      r.certificadosExistentes ? `${r.certificadosExistentes} já importados antes` : "",
      r.semCpfValido.length ? `sem CPF válido: ${r.semCpfValido.join(", ")}` : "",
    ].filter(Boolean);
    return `Concluído: ${partes.join(" · ")}.`;
  }, ["/admin"]);
}

export async function acaoModelosAdmissao() {
  return executar(async () => {
    const a = await exigirEquipe("admissao.gerir");
    const r = await importarModelosAdmissao(a);
    return `${r.novos} modelo(s) de documento trazido(s) como "a validar"; ${r.existentes} já existiam no portal.`;
  }, ["/admin/importar"]);
}
