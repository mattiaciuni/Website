import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Terminal,
  UserRoundCheck,
} from "lucide-react";
import { getSessionUser, safeNextPath } from "@/lib/auth";
import { config, discordOAuthConfigured } from "@/lib/config";
import { devLoginAction } from "@/app/actions/auth";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/layout";
import { Logo } from "@/components/ui/layout";
import { DiscordIcon } from "@/components/site/social-icons";
import { buttonClass } from "@/components/ui/button";

const ERRORS: Record<string, string> = {
  oauth_non_configurato:
    "L'accesso Discord non è ancora configurato su questo ambiente. Lo staff deve inserire DISCORD_CLIENT_ID e DISCORD_CLIENT_SECRET nel file .env.",
  oauth_fallito: "Non è stato possibile completare l'accesso con Discord. Riprova tra poco.",
  state_non_valido: "La sessione di accesso è scaduta o non valida. Riprova.",
  accesso_annullato: "Hai annullato l'autorizzazione Discord.",
  profilo_non_disponibile: "Discord non ha restituito il profilo richiesto. Riprova.",
  dev_disabilitato: "Il login di sviluppo è disabilitato.",
  rate: "Troppi tentativi di accesso. Attendi un minuto e riprova.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; errore?: string }>;
}) {
  const params = await searchParams;
  const user = await getSessionUser();
  if (user) redirect("/dashboard");

  const next = safeNextPath(params.next, "/dashboard");
  const error = params.errore ? ERRORS[params.errore] ?? "Si è verificato un errore." : null;

  return (
    <div className="relative min-h-[calc(100vh-68px)] overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(24,80,168,.28),transparent_55%)]" />
      <div className="pointer-events-none absolute inset-0 grid-bg opacity-40 mask-fade-bottom" />

      <div className="container-page relative grid min-h-[calc(100vh-68px)] items-center gap-12 py-14 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="hidden lg:block">
          <Link
            href="/"
            className="mb-8 inline-flex items-center gap-2 text-[12px] font-medium text-slate-500 transition hover:text-slate-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Torna alla home
          </Link>
          <Logo size="lg" />

          <h1 className="mt-10 font-display text-5xl font-semibold uppercase leading-[0.95] text-white">
            Il tuo accesso
            <span className="mt-1 block text-gradient-brand">alla città</span>
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-slate-400">
            Un unico account Discord per gestire profilo, background, whitelist, candidature e
            appuntamenti con EMS e LSPD.
          </p>

          <div className="mt-10 space-y-3">
            {[
              {
                icon: ShieldCheck,
                title: "OAuth2 ufficiale Discord",
                text: "Nessuna password condivisa con il portale. Autorizzi solo le informazioni necessarie.",
              },
              {
                icon: BadgeCheck,
                title: "Verifica automatica",
                text: "Controlliamo presenza e ruoli nel server Discord tramite bot.",
              },
              {
                icon: UserRoundCheck,
                title: "Un profilo, tutta la città",
                text: "Whitelist, bandi e appuntamenti collegati al tuo Discord ID.",
              },
            ].map((item) => (
              <div key={item.title} className="glass flex gap-3.5 rounded-2xl p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-brand-500/20 bg-brand-500/[0.08] text-brand-300">
                  <item.icon size={18} />
                </span>
                <div>
                  <p className="text-[13.5px] font-semibold text-white">{item.title}</p>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-slate-500">{item.text}</p>
                </div>
              </div>
            ))}
          </div>

          <p className="mt-8 flex items-center gap-2 text-[11px] text-slate-600">
            <Sparkles className="h-3.5 w-3.5" />
            Riverside RP non richiede mai il tuo token Discord.
          </p>
        </div>

        <div className="mx-auto w-full max-w-md">
          <div className="mb-6 flex justify-center lg:hidden">
            <Logo size="lg" />
          </div>

          <div className="glass-strong rounded-3xl p-6 shadow-card sm:p-8">
            <div className="text-center">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#5865F2]/15 text-[#8b95ff]">
                <DiscordIcon className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-xl font-semibold tracking-tight text-white">Accedi al portale</h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">
                Usa il tuo account Discord per entrare nella tua area personale.
              </p>
            </div>

            {error && (
              <Alert tone="danger" className="mt-5">
                {error}
              </Alert>
            )}

            {!discordOAuthConfigured && (
              <Alert tone="warning" title="OAuth2 non configurato" className="mt-5">
                Inserisci <code className="rounded bg-black/30 px-1">DISCORD_CLIENT_ID</code> e{" "}
                <code className="rounded bg-black/30 px-1">DISCORD_CLIENT_SECRET</code> nel file{" "}
                <code className="rounded bg-black/30 px-1">.env</code> e imposta la redirect URI{" "}
                <code className="break-all rounded bg-black/30 px-1">{config.discord.redirectUri}</code>{" "}
                nella pagina OAuth2 dell'applicazione Discord.
              </Alert>
            )}

            <a
              href={`/api/auth/discord/login?next=${encodeURIComponent(next)}`}
              className={buttonClass({
                variant: "discord",
                size: "lg",
                className: `mt-6 w-full ${!discordOAuthConfigured ? "pointer-events-none opacity-60" : ""}`,
              })}
              aria-disabled={!discordOAuthConfigured}
            >
              <DiscordIcon className="h-5 w-5" />
              Continua con Discord
            </a>

            <p className="mt-4 text-center text-[11px] leading-relaxed text-slate-500">
              Accedendo accetti il{" "}
              <Link href="/regolamento" className="text-slate-400 underline underline-offset-2 hover:text-slate-200">
                regolamento della community
              </Link>{" "}
              e l&apos;informativa sul trattamento dei dati.
            </p>

            {config.devLoginEnabled && (
              <>
                <div className="my-6 flex items-center gap-3">
                  <span className="h-px flex-1 bg-white/[0.07]" />
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600">
                    Ambiente di sviluppo
                  </span>
                  <span className="h-px flex-1 bg-white/[0.07]" />
                </div>
                <form action={devLoginAction}>
                  <input type="hidden" name="next" value={next} />
                  <Button type="submit" variant="secondary" className="w-full">
                    <Terminal className="h-4 w-4" />
                    Entra come Founder di test
                  </Button>
                </form>
                <p className="mt-2 text-center text-[10.5px] text-slate-600">
                  Visibile solo con <code>ALLOW_DEV_LOGIN=true</code> in development.
                </p>
              </>
            )}

            <div className="mt-6 grid grid-cols-2 gap-2 text-[11px] text-slate-500">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Verifica ruoli
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Dati protetti
              </span>
            </div>
          </div>

          <p className="mt-5 text-center text-[11.5px] text-slate-600">
            Problemi ad accedere?{" "}
            <Link href="/contatti" className="text-slate-400 hover:text-slate-200">
              Contatta lo staff
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
