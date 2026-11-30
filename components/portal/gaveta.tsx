"use client";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { Icone } from "@/components/icones";

/** Menu lateral em gaveta no celular; no computador fica fixo. */
export function Gaveta({ children }: { children: React.ReactNode }) {
  const [aberta, setAberta] = useState(false);
  const p = usePathname();
  useEffect(() => setAberta(false), [p]);
  return (
    <>
      <button type="button" onClick={() => setAberta(true)} className="rounded-lg p-2 text-palla-azul-escuro hover:bg-slate-100 lg:hidden" aria-label="Abrir menu">
        <Icone nome="menu" />
      </button>
      {aberta && <div className="fixed inset-0 z-40 bg-palla-noite/50 backdrop-blur-sm lg:hidden" onClick={() => setAberta(false)} aria-hidden />}
      <div className={`fixed inset-y-0 left-0 z-50 w-72 transition-transform lg:hidden ${aberta ? "translate-x-0" : "-translate-x-full"}`}>
        <button type="button" onClick={() => setAberta(false)} className="absolute right-3 top-4 z-10 rounded-lg p-1.5 text-white/70 hover:bg-white/10" aria-label="Fechar menu"><Icone nome="x" /></button>
        {children}
      </div>
    </>
  );
}
