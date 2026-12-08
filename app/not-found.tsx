import Link from "next/link";
import { Compass } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Logo } from "@/components/ui/layout";

export default function NotFound() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-16">
      <div className="pointer-events-none absolute inset-0 grid-bg opacity-30" />
      <div className="pointer-events-none absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full bg-brand-500/15 blur-[110px]" />
      <div className="relative text-center">
        <div className="flex justify-center">
          <Logo size="lg" />
        </div>
        <p className="mt-10 font-display text-[100px] font-semibold leading-none text-white/10">404</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">Strada chiusa</h1>
        <p className="mx-auto mt-2 max-w-md text-[14px] leading-relaxed text-slate-400">
          La pagina che cerchi non esiste o è stata spostata. Torna in città e riprendi il tuo
          percorso.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/" className={buttonClass()}>
            <Compass className="h-4 w-4" /> Torna alla home
          </Link>
          <Link href="/dashboard" className={buttonClass({ variant: "secondary" })}>
            Vai alla dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
