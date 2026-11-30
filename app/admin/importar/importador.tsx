"use client";
import { useMemo, useRef, useState } from "react";
import { Icone } from "@/components/icones";

type Colab = { id: string; nome: string };
type Tipo = "ASO" | "CERTIFICADO_EXTERNO" | "ADMISSIONAL" | "OUTRO";
type Item = {
  chave: string; arquivo: File; caminho: string; pasta: string; colaboradorId: string | null;
  categoria: "CERT" | "EXAME" | "PESSOAL"; tipo: Tipo; descricao: string; emitidoEm: string | null;
  estado: "novo" | "existente" | "enviado" | "erro" | "duplicado"; erro?: string; hash?: string;
};

const PARTE = 3 * 1024 * 1024;
const ACEITOS = /\.(pdf|jpe?g|png|webp)$/i;
const MIME: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };
const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();

/** Classifica um arquivo pela pasta ("4 - Ordem de Serviço e Certificados", "5 - Exames"…) e pelo nome. */
function classificar(categoriaPasta: string, nome: string): Pick<Item, "categoria" | "tipo" | "descricao"> | null {
  const n = norm(nome.replace(/\.[^.]+$/, ""));
  const num = categoriaPasta.match(/^\s*(\d+)/)?.[1];
  if (num === "4") {
    const nr = n.match(/\bNR\s*(\d{1,2})\b/);
    if (/ANUENCIA/.test(n)) return { categoria: "CERT", tipo: "OUTRO", descricao: `Carta de anuência${nr ? ` NR-${nr[1].padStart(2, "0")}` : ""}` };
    if (/AVALIA|\bAV\b|PROVA/.test(n)) return { categoria: "CERT", tipo: "OUTRO", descricao: `Avaliação de treinamento${nr ? ` NR-${nr[1].padStart(2, "0")}` : ""}` };
    if (/\bOS\b|ORDEM DE SERVICO/.test(n)) return { categoria: "CERT", tipo: "OUTRO", descricao: "Ordem de serviço de segurança" };
    if (/GUINDASTE/.test(n)) return { categoria: "CERT", tipo: "CERTIFICADO_EXTERNO", descricao: "Certificado — operador de guindaste" };
    if (/PEMT|PLATAFORMA/.test(n)) return { categoria: "CERT", tipo: "CERTIFICADO_EXTERNO", descricao: "Certificado NR-18 — operador de PEMT" };
    if (/SINALEIRO|AMARRADOR/.test(n)) return { categoria: "CERT", tipo: "CERTIFICADO_EXTERNO", descricao: "Certificado NR-18 — sinaleiro / amarrador de cargas" };
    if (nr) return { categoria: "CERT", tipo: "CERTIFICADO_EXTERNO", descricao: `Certificado NR-${nr[1].padStart(2, "0")}` };
    if (/\bNRS\b/.test(n)) return { categoria: "CERT", tipo: "CERTIFICADO_EXTERNO", descricao: "Certificados de NRs (conjunto)" };
    return { categoria: "CERT", tipo: "CERTIFICADO_EXTERNO", descricao: "Certificado de treinamento" };
  }
  if (num === "5") {
    if (/\bASO\b/.test(n)) return { categoria: "EXAME", tipo: "ASO", descricao: /ADMISSIONAL/.test(n) ? "ASO admissional" : /PERIODICO/.test(n) ? "ASO periódico" : "ASO" };
    if (/PSICO/.test(n)) return { categoria: "EXAME", tipo: "OUTRO", descricao: "Exame complementar — avaliação psicossocial" };
    if (/ACUIDADE/.test(n)) return { categoria: "EXAME", tipo: "OUTRO", descricao: "Exame complementar — acuidade visual" };
    return { categoria: "EXAME", tipo: "OUTRO", descricao: "Exame complementar" };
  }
  if (num === "1") return { categoria: "PESSOAL", tipo: "ADMISSIONAL", descricao: `Documento pessoal — ${nome.replace(/\.[^.]+$/, "").replace(/^.*? - /, "")}` };
  if (num === "3") return { categoria: "PESSOAL", tipo: "ADMISSIONAL", descricao: `Contratação — ${nome.replace(/\.[^.]+$/, "").replace(/^.*? - /, "")}` };
  return null; // 2 (modelos para imprimir), 6 mensais, 7 atestados e 8 férias ficam de fora
}

function dataDoNome(nome: string): string | null {
  const m = nome.match(/(\d{2})[.\-_/](\d{2})[.\-_/](\d{2,4})/);
  if (!m) return null;
  const ano = m[3].length === 2 ? `20${m[3]}` : m[3];
  const [d, mes] = [Number(m[1]), Number(m[2])];
  if (d < 1 || d > 31 || mes < 1 || mes > 12) return null;
  return `${ano}-${m[2]}-${m[1]}`;
}

async function sha256(f: File) {
  const h = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function post(acao: string, corpo: BodyInit, extra = "") {
  const r = await fetch(`/api/importar?acao=${acao}${extra}`, { method: "POST", body: corpo, headers: typeof corpo === "string" ? { "Content-Type": "application/json" } : undefined });
  const j = await r.json().catch(() => ({ erro: `Erro ${r.status}` }));
  if (!r.ok) throw new Error(j.erro ?? `Erro ${r.status}`);
  return j;
}

const ROTULO_TIPO: Record<Tipo, string> = { ASO: "ASO", CERTIFICADO_EXTERNO: "Certificado", ADMISSIONAL: "Admissional", OUTRO: "Outro" };

export function Importador({ colaboradores, podePessoal }: { colaboradores: Colab[]; podePessoal: boolean }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [itens, setItens] = useState<Item[]>([]);
  const [ignorados, setIgnorados] = useState(0);
  const [vinculo, setVinculo] = useState<Record<string, string>>({});
  const [incluir, setIncluir] = useState({ CERT: true, EXAME: true, PESSOAL: false });
  const [fase, setFase] = useState<"escolher" | "conferindo" | "pronto" | "enviando" | "fim">("escolher");
  const [progresso, setProgresso] = useState({ feito: 0, total: 0, bytes: 0, totalBytes: 0 });

  const porNome = useMemo(() => new Map(colaboradores.map((c) => [norm(c.nome), c.id])), [colaboradores]);

  async function escolher(lista: FileList | null) {
    if (!lista?.length) return;
    setFase("conferindo");
    const novos: Item[] = [];
    let fora = 0;
    for (const f of Array.from(lista)) {
      const caminho = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      const partes = caminho.split("/");
      if (!ACEITOS.test(f.name) || partes.some((p) => /^(antigos?|superados?)$/i.test(p.trim()))) { fora++; continue; }
      // pasta do funcionário: "01 - JEAN DA SILVA" (ou só o nome); a seguinte é a categoria "4 - …"
      const i = partes.findIndex((p, k) => k < partes.length - 2 && /^\s*\d+\s*-\s*[A-Za-zÀ-ú]/.test(p) && /^\s*\d\s*-/.test(partes[k + 1] ?? "") && !/^\s*\d\s*-/.test(p));
      if (i < 0) { fora++; continue; }
      const pasta = partes[i].replace(/^\s*\d+\s*-\s*/, "").split(" - ")[0].trim();
      const cls = classificar(partes[i + 1], f.name);
      if (!cls) { fora++; continue; }
      novos.push({
        chave: caminho, arquivo: f, caminho, pasta, colaboradorId: porNome.get(norm(pasta)) ?? null,
        ...cls, emitidoEm: dataDoNome(f.name), estado: "novo",
      });
    }
    setIgnorados(fora);
    setItens(novos);
    setFase("pronto");
  }

  const pastas = useMemo(() => {
    const m = new Map<string, { pasta: string; auto: string | null; qtd: Record<string, number> }>();
    for (const i of itens) {
      const p = m.get(i.pasta) ?? { pasta: i.pasta, auto: i.colaboradorId, qtd: {} };
      p.qtd[i.categoria] = (p.qtd[i.categoria] ?? 0) + 1;
      m.set(i.pasta, p);
    }
    return [...m.values()].sort((a, b) => a.pasta.localeCompare(b.pasta));
  }, [itens]);

  const alvo = (i: Item) => vinculo[i.pasta] ?? i.colaboradorId;
  const selecionados = itens.filter((i) => incluir[i.categoria] && alvo(i) && alvo(i) !== "-" && (i.categoria !== "PESSOAL" || podePessoal));

  async function importar() {
    setFase("enviando");
    const fila = selecionados.filter((i) => i.estado === "novo" || i.estado === "erro");
    const totalBytes = fila.reduce((s, i) => s + i.arquivo.size, 0);
    setProgresso({ feito: 0, total: fila.length, bytes: 0, totalBytes });
    const atualizar = (chave: string, mud: Partial<Item>) => setItens((l) => l.map((x) => (x.chave === chave ? { ...x, ...mud } : x)));
    let bytes = 0;
    for (let k = 0; k < fila.length; k++) {
      const i = fila[k];
      try {
        const hash = i.hash ?? await sha256(i.arquivo);
        const envioId = crypto.randomUUID();
        const n = Math.max(1, Math.ceil(i.arquivo.size / PARTE));
        for (let p = 0; p < n; p++) await post("parte", i.arquivo.slice(p * PARTE, (p + 1) * PARTE), `&envio=${envioId}&indice=${p}`);
        const ext = i.arquivo.name.split(".").pop()!.toLowerCase();
        const r = await post("concluir", JSON.stringify({
          envioId, partes: n, colaboradorId: alvo(i), tipo: i.tipo, descricao: i.descricao, caminhoOriginal: i.caminho,
          hash, nomeArquivo: i.arquivo.name, mime: i.arquivo.type || MIME[ext], emitidoEm: i.emitidoEm,
        }));
        atualizar(i.chave, { estado: r.duplicado ? "duplicado" : "enviado", hash });
      } catch (e) {
        atualizar(i.chave, { estado: "erro", erro: (e as Error).message });
      }
      bytes += i.arquivo.size;
      setProgresso({ feito: k + 1, total: fila.length, bytes, totalBytes });
    }
    setFase("fim");
  }

  const mb = (b: number) => `${(b / 1048576).toFixed(1).replace(".", ",")} MB`;
  const contagem = (e: Item["estado"]) => selecionados.filter((i) => i.estado === e).length;
  const erros = itens.filter((i) => i.estado === "erro");

  if (fase === "escolher" || fase === "conferindo") {
    return (
      <button type="button" onClick={() => entrada.current?.click()} disabled={fase === "conferindo"}
        className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-palla-azul/30 bg-palla-azul-claro/40 px-6 py-12 text-center transition hover:border-palla-azul hover:bg-palla-azul-claro">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-white text-palla-azul shadow-cartao"><Icone nome="importar" className="h-7 w-7" /></span>
        <span className="titulo text-lg font-semibold text-palla-azul-escuro">{fase === "conferindo" ? "Lendo a pasta…" : "Selecionar a pasta dos funcionários"}</span>
        <span className="max-w-lg text-sm text-tinta-suave">Escolha a pasta que contém as pastinhas no formato <b>“01 - NOME DO FUNCIONÁRIO”</b>, com as subpastas “4 - Ordem de Serviço e Certificados” e “5 - Exames”. Os arquivos são lidos no seu computador e só os selecionados são enviados.</span>
        <input ref={entrada} type="file" className="hidden" multiple onChange={(e) => escolher(e.target.files)}
          {...({ webkitdirectory: "", directory: "" } as Record<string, string>)} />
      </button>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-linha bg-white p-4 shadow-cartao">
        <p className="text-sm"><b className="tabular-nums">{itens.length}</b> arquivos reconhecidos em <b>{pastas.length}</b> pastas · {ignorados} ignorados (modelos, mensais, atestados, férias, versões antigas)</p>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={incluir.CERT} onChange={(e) => setIncluir({ ...incluir, CERT: e.target.checked })} disabled={fase !== "pronto"} />Certificados e OS</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={incluir.EXAME} onChange={(e) => setIncluir({ ...incluir, EXAME: e.target.checked })} disabled={fase !== "pronto"} />ASO e exames</label>
          {podePessoal && <label className="flex items-center gap-2"><input type="checkbox" checked={incluir.PESSOAL} onChange={(e) => setIncluir({ ...incluir, PESSOAL: e.target.checked })} disabled={fase !== "pronto"} />Documentos pessoais e contratação</label>}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-linha bg-white shadow-cartao">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead><tr className="border-b border-linha text-xs uppercase tracking-wide text-tinta-suave">
            <th className="px-5 py-2.5 font-medium">Pasta</th><th className="px-3 font-medium">Colaborador no portal</th>
            <th className="px-3 text-right font-medium">Certificados</th><th className="px-3 text-right font-medium">Exames</th><th className="px-5 text-right font-medium">Pessoais</th>
          </tr></thead>
          <tbody className="divide-y divide-linha">
            {pastas.map((p) => {
              const v = vinculo[p.pasta] ?? p.auto ?? "";
              return (
                <tr key={p.pasta} className={v && v !== "-" ? "" : "bg-amber-50/60"}>
                  <td className="px-5 py-2.5 font-medium">{p.pasta}</td>
                  <td className="px-3 py-1.5">
                    <select value={v} disabled={fase !== "pronto"} onChange={(e) => setVinculo({ ...vinculo, [p.pasta]: e.target.value })}
                      className="w-full max-w-xs rounded-lg border border-linha bg-white px-2 py-1.5 text-sm">
                      <option value="">— escolher —</option><option value="-">Não importar</option>
                      {colaboradores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                    {p.auto && !vinculo[p.pasta] && <span className="ml-2 text-xs text-emerald-700">automático</span>}
                  </td>
                  <td className="px-3 text-right tabular-nums">{p.qtd.CERT ?? 0}</td>
                  <td className="px-3 text-right tabular-nums">{p.qtd.EXAME ?? 0}</td>
                  <td className="px-5 text-right tabular-nums text-tinta-suave">{p.qtd.PESSOAL ?? 0}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {fase === "pronto" && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={importar} disabled={!selecionados.length}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-palla-azul px-5 text-sm font-semibold text-white shadow-sm hover:bg-palla-azul-escuro disabled:bg-slate-300">
            <Icone nome="importar" className="h-4 w-4" />Importar {selecionados.length} arquivos ({mb(selecionados.reduce((s, i) => s + i.arquivo.size, 0))})
          </button>
          <button type="button" onClick={() => { setItens([]); setVinculo({}); setFase("escolher"); }} className="text-sm font-medium text-tinta-suave hover:text-tinta">Escolher outra pasta</button>
          <p className="w-full text-xs text-tinta-suave">Arquivos idênticos que já estão no portal são pulados. Tudo entra como <b>pendente de conferência</b>: confira validade, emitente e conclusão do ASO na ficha de cada colaborador.</p>
        </div>
      )}

      {(fase === "enviando" || fase === "fim") && (
        <div className="rounded-2xl border border-linha bg-white p-5 shadow-cartao">
          <div className="flex justify-between text-sm"><span className="font-medium">{fase === "fim" ? "Importação concluída" : "Enviando…"}</span><span className="tabular-nums text-tinta-suave">{progresso.feito} de {progresso.total} · {mb(progresso.bytes)} de {mb(progresso.totalBytes)}</span></div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-palla-azul transition-all" style={{ width: `${progresso.totalBytes ? (progresso.bytes / progresso.totalBytes) * 100 : 0}%` }} /></div>
          <p className="mt-3 text-sm"><b>{contagem("enviado")}</b> importados · <b>{contagem("duplicado")}</b> já existiam · <b className={erros.length ? "text-palla-vermelho" : ""}>{erros.length}</b> com erro</p>
          {fase === "enviando" && <p className="mt-1 text-xs text-tinta-suave">Mantenha esta aba aberta até terminar.</p>}
          {erros.length > 0 && (
            <ul className="mt-3 max-h-48 space-y-1 overflow-y-auto text-xs text-red-800">{erros.map((e) => <li key={e.chave}>{e.caminho}: {e.erro}</li>)}</ul>
          )}
          {fase === "fim" && erros.length > 0 && <button type="button" onClick={importar} className="mt-3 text-sm font-semibold text-palla-azul">Tentar de novo os que falharam</button>}
        </div>
      )}
    </div>
  );
}
