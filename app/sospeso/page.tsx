import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { logoutAction } from "@/app/actions/auth";
import { buttonClass } from "@/components/ui/button";
import { Logo } from "@/components/ui/layout";

export const metadata = { title: "Accesso sospeso" };

export default async function SuspendedPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-16">
      <div className="pointer-events-none absolute inset-0 grid-bg opacity-30" />
      <div className="pointer-events-none absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full bg-red-500/10 blur-[100px]" />
      <div className="glass-strong relative w-full max-w-lg rounded-3xl p-8 text-center">
        <div className="flex justify-center">
          <Logo />
        </div>
        <div className="mx-auto mt-8 grid h-14 w-14 place-items-center rounded-2xl border border-red-500/25 bg-red-500/10 text-red-400">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="mt-5 text-xl font-semibold text-white">Accesso sospeso</h1>
        <p className="mt-2 text-[13.5px] leading-relaxed text-slate-400">
          Il tuo accesso al portale è stato sospeso dallo staff.
          {user.suspensionReason ? ` Motivazione: ${user.suspensionReason}` : ""}
        </p>
        <p className="mt-3 text-[12px] leading-relaxed text-slate-500">
          Se ritieni che si tratti di un errore, apri un ticket nel Discord ufficiale indicando il
          tuo Discord ID <span className="font-mono text-slate-400">{user.discordId}</span>.
        </p>
        <div className="mt-6 flex flex-col gap-2">
          <Link href="/contatti" className={buttonClass({ variant: "secondary" })}>
            Contatta lo staff
          </Link>
          <form action={logoutAction}>
            <button type="submit" className={buttonClass({ variant: "ghost", className: "w-full" })}>
              Esci dall&apos;account
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
