"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icone } from "@/components/icones";

export function NavLink({ href, icone, children, aoClicar }: { href: string; icone: string; children: React.ReactNode; aoClicar?: () => void }) {
  const p = usePathname();
  const ativo = href === "/admin" ? p === "/admin" : p.startsWith(href);
  return (
    <Link href={href} onClick={aoClicar} aria-current={ativo ? "page" : undefined}
      className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition ${ativo ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/5 hover:text-white"}`}>
      {ativo && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-palla-vermelho" aria-hidden />}
      <Icone nome={icone} className={`h-[18px] w-[18px] shrink-0 ${ativo ? "text-white" : "text-white/45 group-hover:text-white/80"}`} />
      <span className="truncate">{children}</span>
    </Link>
  );
}
