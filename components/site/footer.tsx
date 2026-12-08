import Link from "next/link";
import { ArrowUpRight, Mail } from "lucide-react";
import { Logo } from "@/components/ui/layout";
import { buttonClass } from "@/components/ui/button";
import { config } from "@/lib/config";
import { DiscordIcon, InstagramIcon, TiktokIcon, TwitchIcon, YoutubeIcon } from "@/components/site/social-icons";

export function Footer() {
  const socials = [
    { href: config.community.instagram, label: "Instagram", Icon: InstagramIcon },
    { href: config.community.tiktok, label: "TikTok", Icon: TiktokIcon },
    { href: config.community.youtube, label: "YouTube", Icon: YoutubeIcon },
    { href: config.community.twitch, label: "Twitch", Icon: TwitchIcon },
  ].filter((s) => s.href);

  return (
    <footer className="relative mt-20 border-t border-white/[0.07] bg-ink-950">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand-500/40 to-transparent" />
      <div className="container-page py-14">
        <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr_1fr_1.2fr]">
          <div>
            <Logo size="md" />
            <p className="mt-4 max-w-sm text-[13px] leading-relaxed text-slate-500">
              Il portale ufficiale di Riverside RP. Una città, infinite storie. Entra con Discord,
              costruisci il tuo personaggio e scrivi la tua storia.
            </p>
            <div className="mt-5 flex items-center gap-2">
              {config.community.invite && (
                <a
                  href={config.community.invite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClass({ variant: "discord", size: "sm" })}
                >
                  <DiscordIcon className="h-4 w-4" />
                  Entra nel Discord
                </a>
              )}
              <a
                href={`mailto:${config.community.email}`}
                className={buttonClass({ variant: "secondary", size: "sm" })}
              >
                <Mail className="h-4 w-4" />
                Contattaci
              </a>
            </div>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">Portale</p>
            <ul className="mt-4 space-y-2.5 text-[13px]">
              {[
                { href: "/bandi", label: "Bandi aperti" },
                { href: "/regolamento", label: "Regolamento" },
                { href: "/chi-siamo", label: "Chi siamo" },
                { href: "/contatti", label: "Contatti" },
              ].map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-slate-500 transition hover:text-slate-200">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">Area utente</p>
            <ul className="mt-4 space-y-2.5 text-[13px]">
              {[
                { href: "/login", label: "Accedi con Discord" },
                { href: "/dashboard", label: "Dashboard" },
                { href: "/dashboard/whitelist", label: "Richiedi whitelist" },
                { href: "/dashboard/appuntamenti", label: "Appuntamenti EMS / LSPD" },
              ].map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-slate-500 transition hover:text-slate-200">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">Community</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {socials.length === 0 && (
                <p className="text-[13px] text-slate-500">I canali social ufficiali saranno pubblicati qui.</p>
              )}
              {socials.map(({ href, label, Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={label}
                  className="grid h-10 w-10 place-items-center rounded-xl border border-white/10 bg-white/[0.03] text-slate-400 transition hover:border-brand-500/40 hover:bg-brand-500/10 hover:text-brand-300"
                >
                  <Icon className="h-4 w-4" />
                </a>
              ))}
            </div>
            <div className="mt-5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
              <p className="text-[12px] font-semibold text-slate-300">Supporto staff</p>
              <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
                Apri un ticket nel Discord ufficiale per assistenza su whitelist, bandi e appuntamenti.
              </p>
              {config.community.invite && (
                <a
                  href={config.community.invite}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-brand-400 hover:text-brand-300"
                >
                  Apri Discord <ArrowUpRight className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-white/[0.06] pt-6 text-[12px] text-slate-600 sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Riverside RP. Tutti i diritti riservati.</p>
          <p className="max-w-xl text-slate-600">
            Riverside RP non è affiliato a Rockstar Games, Take-Two Interactive o Discord Inc.
            Tutti i marchi appartengono ai rispettivi proprietari.
          </p>
        </div>
      </div>
    </footer>
  );
}
