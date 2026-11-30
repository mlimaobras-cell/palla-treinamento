"use client";
// Envio de um documento da admissão pelo celular: tira foto ou escolhe arquivo, reduz as fotos no próprio aparelho,
// manda em partes (retoma de onde parou se a conexão cair) e o servidor junta tudo num PDF.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TAMANHO_PARTE } from "@/lib/envio-partes";

type Arq = { arquivo: File; tipo: "image/jpeg" | "image/png" | "application/pdf"; blob?: Blob; envio: string; previa?: string };
const LADO_MAX = 1600;
const MAX_PDF = 10 * 1024 * 1024;

async function reduzirFoto(f: File): Promise<Blob> {
  const bmp = await createImageBitmap(f).catch(() => null);
  if (!bmp) throw new Error(`Não consegui abrir a foto ${f.name}. Tente tirar de novo.`);
  const esc = Math.min(1, LADO_MAX / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * esc); c.height = Math.round(bmp.height * esc);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error("Falha ao preparar a foto."))), "image/jpeg", 0.8));
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function tentar<T>(fn: () => Promise<T>, vezes = 4): Promise<T> {
  let ultimo: unknown;
  for (let i = 0; i < vezes; i++) {
    try { return await fn(); } catch (e) { ultimo = e; await espera(800 * 2 ** i); }
  }
  throw ultimo;
}

export function EnvioAdmissao({ token, itemId, rotulo = "Enviar" }: { token: string; itemId: string; rotulo?: string }) {
  const [arqs, setArqs] = useState<Arq[]>([]);
  const [estado, setEstado] = useState<{ tipo: "ok" | "erro" | "info"; texto: string } | null>(null);
  const [progresso, setProgresso] = useState<number | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function escolher(lista: FileList | null) {
    if (!lista) return;
    setEstado(null);
    const novos: Arq[] = [];
    for (const f of Array.from(lista)) {
      const pdf = f.type === "application/pdf";
      if (!pdf && !f.type.startsWith("image/")) { setEstado({ tipo: "erro", texto: `${f.name}: envie foto ou PDF.` }); continue; }
      if (pdf && f.size > MAX_PDF) { setEstado({ tipo: "erro", texto: `${f.name} tem mais de 10 MB.` }); continue; }
      try {
        const blob = pdf ? f : await reduzirFoto(f);
        novos.push({ arquivo: f, tipo: pdf ? "application/pdf" : "image/jpeg", blob, envio: crypto.randomUUID(), previa: pdf ? undefined : URL.createObjectURL(blob) });
      } catch (e) { setEstado({ tipo: "erro", texto: (e as Error).message }); }
    }
    setArqs((a) => [...a, ...novos].slice(0, 10));
    if (entrada.current) entrada.current.value = "";
  }

  async function enviar() {
    if (!arqs.length) return;
    setEstado({ tipo: "info", texto: "Enviando…" });
    try {
      const total = arqs.reduce((s, a) => s + Math.ceil(a.blob!.size / TAMANHO_PARTE), 0);
      let feitas = 0;
      setProgresso(0);
      for (const a of arqs) {
        const n = Math.ceil(a.blob!.size / TAMANHO_PARTE);
        const base = `/api/admissao/${token}/partes?envio=${a.envio}`;
        const ja = await tentar(async () => {
          const r = await fetch(base);
          if (r.status === 403) throw Object.assign(new Error("Este link venceu ou foi cancelado. Fale com o RH."), { fatal: true });
          return (await r.json()).recebidas as number[];
        });
        for (let i = 0; i < n; i++) {
          if (!ja.includes(i)) {
            const pedaco = a.blob!.slice(i * TAMANHO_PARTE, (i + 1) * TAMANHO_PARTE);
            await tentar(async () => {
              const r = await fetch(`${base}&indice=${i}`, { method: "POST", body: pedaco });
              if (!r.ok) throw new Error("Falha de conexão");
            });
          }
          feitas++;
          setProgresso(Math.round((feitas / total) * 100));
        }
      }
      const r = await tentar(() => fetch(`/api/admissao/${token}/concluir`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, arquivos: arqs.map((a) => ({ envio: a.envio, partes: Math.ceil(a.blob!.size / TAMANHO_PARTE), tipo: a.tipo, nome: a.arquivo.name })) }),
      }));
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro ?? "Não foi possível concluir o envio.");
      setArqs([]);
      setEstado({ tipo: "ok", texto: "Recebido! O RH vai conferir." });
      router.refresh();
    } catch (e) {
      // as partes que chegaram ficam guardadas: tocar em Enviar de novo continua de onde parou
      setEstado({ tipo: "erro", texto: (e as { fatal?: boolean }).fatal ? (e as Error).message : `${(e as Error).message || "A conexão caiu"}. Toque em "${rotulo}" de novo para continuar de onde parou.` });
    } finally {
      setProgresso(null);
    }
  }

  return (
    <div className="mt-3 space-y-3">
      <input ref={entrada} type="file" accept="image/*,application/pdf" multiple className="hidden" onChange={(e) => escolher(e.target.files)} />
      {arqs.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {arqs.map((a, i) => (
            <li key={a.envio} className="relative">
              {a.previa
                ? <img src={a.previa} alt="" className="h-16 w-16 rounded-lg border border-linha object-cover" />
                : <span className="flex h-16 w-16 items-center justify-center rounded-lg border border-linha bg-fundo text-xs font-semibold">PDF</span>}
              <button type="button" aria-label="Remover" onClick={() => setArqs((x) => x.filter((_, j) => j !== i))}
                className="absolute -right-1.5 -top-1.5 h-6 w-6 rounded-full bg-palla-vermelho text-xs font-bold text-white">×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => entrada.current?.click()} disabled={progresso !== null}
          className="rounded-lg border border-palla-azul px-4 py-2.5 text-sm font-semibold text-palla-azul disabled:opacity-50">
          {arqs.length ? "Adicionar mais" : "Tirar foto ou escolher arquivo"}
        </button>
        {arqs.length > 0 && (
          <button type="button" onClick={enviar} disabled={progresso !== null}
            className="rounded-lg bg-palla-azul px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">
            {progresso !== null ? `Enviando ${progresso}%` : `${rotulo} (${arqs.length} ${arqs.length === 1 ? "arquivo" : "arquivos"})`}
          </button>
        )}
      </div>
      {arqs.length > 1 && progresso === null && <p className="text-xs text-tinta-suave">As fotos viram um único PDF, na ordem acima (ex.: frente e verso).</p>}
      {estado && <p role="status" className={`text-sm ${estado.tipo === "erro" ? "text-palla-vermelho" : estado.tipo === "ok" ? "text-emerald-700" : "text-tinta-suave"}`}>{estado.texto}</p>}
    </div>
  );
}
