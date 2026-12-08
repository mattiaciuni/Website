import Link from "next/link";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarClock,
  Car,
  Radio,
  Scale,
  ShieldCheck,
  Stethoscope,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";
import { tenderAvailability } from "@/lib/tenders";

export type TenderCardData = {
  slug: string;
  name: string;
  category: string;
  shortDescription: string;
  slots: number;
  approved?: number;
  closesAt?: Date | null;
  logoUrl?: string | null;
  isOpen?: boolean;
};

const CATEGORY_ICON: Record<string, typeof Car> = {
  Attività: Car,
  Fazioni: ShieldCheck,
  Sanità: Stethoscope,
  Giustizia: Scale,
  Staff: Users,
  Community: Radio,
};

const CATEGORY_ICON_FALLBACK = BriefcaseBusiness;

export function TenderCard({ tender }: { tender: TenderCardData }) {
  const approved = tender.approved ?? 0;
  const { remaining, full } = tenderAvailability(tender.slots, approved);
  const isOpen = tender.isOpen ?? true;
  const Icon = CATEGORY_ICON[tender.category] ?? CATEGORY_ICON_FALLBACK;

  return (
    <Link
      href={`/bandi/${tender.slug}`}
      className="card-hover group relative flex flex-col overflow-hidden rounded-2xl border border-white/[0.075] bg-ink-850/80 shadow-card"
    >
      <div className="relative flex h-[104px] items-center justify-between overflow-hidden border-b border-white/[0.06] bg-gradient-to-br from-ink-700/80 via-ink-800 to-ink-850 px-5">
        <div className="pointer-events-none absolute inset-0 opacity-[0.15] grid-bg" />
        <div className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-brand-500/20 blur-2xl transition group-hover:bg-brand-500/30" />
        {tender.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={tender.logoUrl}
            alt={tender.name}
            className="relative h-12 w-12 rounded-xl border border-white/10 object-cover"
          />
        ) : (
          <span className="relative grid h-12 w-12 place-items-center rounded-xl border border-brand-500/25 bg-brand-500/10 text-brand-300">
            <Icon size={22} />
          </span>
        )}
        <div className="relative flex flex-col items-end gap-1.5">
          <Badge tone={isOpen ? "success" : "neutral"} dot>
            {isOpen ? "Bando aperto" : "Chiuso"}
          </Badge>
          <span className="text-[11px] font-medium text-slate-500">{tender.category}</span>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-[16px] font-semibold tracking-tight text-white transition group-hover:text-brand-200">
          {tender.name}
        </h3>
        <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-slate-400">
          {tender.shortDescription}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2.5 text-[12px]">
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Posti</p>
            <p className="mt-0.5 font-semibold text-slate-200">
              {full ? "Esauriti" : `${remaining} disponibili`}
            </p>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Scadenza</p>
            <p className="mt-0.5 flex items-center gap-1 font-semibold text-slate-200">
              <CalendarClock className="h-3 w-3 text-slate-500" />
              {tender.closesAt ? formatDate(tender.closesAt) : "Fino a esaurimento"}
            </p>
          </div>
        </div>

        <div className="mt-auto flex items-center justify-between pt-4">
          <span className="text-[12px] font-medium text-brand-400">Candidati</span>
          <span className="grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-white/[0.03] text-slate-400 transition group-hover:border-brand-500/40 group-hover:bg-brand-500/10 group-hover:text-brand-300">
            <ArrowUpRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
