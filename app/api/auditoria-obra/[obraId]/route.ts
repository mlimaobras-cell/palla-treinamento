import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { auditar } from "@/lib/auditoria";
import { fmtData, fmtDataHora } from "@/lib/formato";
import { pode } from "@/lib/permissoes";
import { obterAtor } from "@/lib/sessao";
import { quadroAuditoriaObra, ROTULO_SITUACAO } from "@/lib/servicos/aptidao";
import { atorVeObra } from "@/lib/servicos/escopo";

const limpo = (s: string) => s.replace(/[–—]/g, "-").replace(/[^\x20-\x7E\xA0-\xFF]/g, "");

export async function GET(req: Request, { params }: { params: Promise<{ obraId: string }> }) {
  const a = await obterAtor();
  if (!a) return new Response("Não autenticado", { status: 401 });
  const { obraId } = await params;
  if (!pode(a, "painel.ver") || !(await atorVeObra(a, obraId))) return new Response("Sem permissão", { status: 403 });
  const q = await quadroAuditoriaObra(obraId).catch(() => null);
  if (!q) return new Response("Não encontrado", { status: 404 });
  const formato = new URL(req.url).searchParams.get("formato");
  await auditar(a, "auditoria_obra.exportada", "obra", obraId, { formato });
  const celula = (x: (typeof q.linhas)[number]["celulas"][number]) => (!x.situacao ? "" : `${ROTULO_SITUACAO[x.situacao]}${x.cert ? ` (${x.cert.numero}${x.validoAte ? ` até ${fmtData(x.validoAte)}` : ""})` : ""}`);
  if (formato === "csv") {
    const cab = ["Funcionário", "Matrícula", "Função", "ASO apto", ...q.cursos.map((k) => k.codigo), "Situação geral"];
    const linhas = q.linhas.map((l) => [l.colaborador.nome, l.colaborador.matriculaRh ?? "", l.colaborador.funcao.nome, l.aso === null ? "sem ASO" : l.aso ? "sim" : "não", ...l.celulas.map(celula), ROTULO_SITUACAO[l.situacao]]);
    const csv = "﻿" + [cab, ...linhas].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="auditoria-${q.obra.codigo}.csv"`, "Cache-Control": "private, no-store" } });
  }
  const doc = await PDFDocument.create();
  const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 841.89, H = 595.28, azul = rgb(0.12, 0.2, 0.45);
  const colNome = 190, colAso = 34, largCurso = Math.max(28, Math.min(60, (W - 80 - colNome - colAso - 60) / Math.max(1, q.cursos.length)));
  let p = doc.addPage([W, H]); let y = H - 40;
  const cabecalho = () => {
    p.drawText(limpo(`PRONTO PARA AUDITORIA - ${q.obra.codigo} ${q.obra.nome}`), { x: 40, y, size: 13, font: fb, color: azul }); y -= 15;
    p.drawText(limpo(`Gerado em ${fmtDataHora(q.geradoEm)} pelo Portal Grupo Palla. OK = atende; PEND = pendente; VENC = vencido; - = não exigido.`), { x: 40, y, size: 8, font: f }); y -= 20;
    p.drawText("Funcionário", { x: 40, y, size: 8, font: fb }); p.drawText("ASO", { x: 40 + colNome, y, size: 8, font: fb });
    q.cursos.forEach((k, i) => p.drawText(limpo(k.codigo).slice(0, 10), { x: 40 + colNome + colAso + i * largCurso, y, size: 6.5, font: fb }));
    p.drawText("Geral", { x: W - 80, y, size: 8, font: fb }); y -= 14;
  };
  cabecalho();
  for (const l of q.linhas) {
    if (y < 50) { p = doc.addPage([W, H]); y = H - 40; cabecalho(); }
    p.drawText(limpo(l.colaborador.nome).slice(0, 38), { x: 40, y, size: 8, font: f });
    p.drawText(l.aso === null ? "-" : l.aso ? "OK" : "NAO", { x: 40 + colNome, y, size: 8, font: f });
    l.celulas.forEach((x, i) => p.drawText(!x.situacao ? "-" : x.situacao === "ATENDE" ? "OK" : x.situacao === "VENCIDO" ? "VENC" : "PEND", { x: 40 + colNome + colAso + i * largCurso, y, size: 7, font: x.situacao && x.situacao !== "ATENDE" ? fb : f, color: x.situacao === "VENCIDO" ? rgb(0.7, 0.1, 0.1) : rgb(0, 0, 0) }));
    p.drawText(limpo(ROTULO_SITUACAO[l.situacao]), { x: W - 80, y, size: 8, font: fb });
    p.drawLine({ start: { x: 40, y: y - 4 }, end: { x: W - 40, y: y - 4 }, thickness: 0.3, color: rgb(0.8, 0.8, 0.85) });
    y -= 16;
  }
  return new Response(new Uint8Array(await doc.save()), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="auditoria-${q.obra.codigo}.pdf"`, "Cache-Control": "private, no-store" } });
}
