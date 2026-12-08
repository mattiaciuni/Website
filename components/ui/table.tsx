import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function Table({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("w-full overflow-x-auto rounded-xl border border-white/[0.07]", className)}>
      <table className="table-base min-w-[720px]">{children}</table>
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  basePath,
  searchParams,
}: {
  page: number;
  totalPages: number;
  basePath: string;
  searchParams: Record<string, string | undefined>;
}) {
  if (totalPages <= 1) return null;
  const href = (p: number) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(searchParams)) {
      if (v && k !== "page") params.set(k, v);
    }
    if (p > 1) params.set("page", String(p));
    const qs = params.toString();
    return `${basePath}${qs ? `?${qs}` : ""}`;
  };

  const pages = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1
  );

  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="text-[12px] text-slate-500">
        Pagina {page} di {totalPages}
      </p>
      <div className="flex items-center gap-1.5">
        {page > 1 && (
          <Link
            href={href(page - 1)}
            className="rounded-lg border border-white/10 px-3 py-1.5 text-[12px] text-slate-300 transition hover:border-white/20 hover:text-white"
          >
            Precedente
          </Link>
        )}
        {pages.map((p, i) => (
          <span key={p} className="flex items-center gap-1.5">
            {i > 0 && pages[i - 1] !== p - 1 && <span className="px-1 text-slate-600">…</span>}
            <Link
              href={href(p)}
              className={cn(
                "grid h-8 w-8 place-items-center rounded-lg border text-[12px] transition",
                p === page
                  ? "border-brand-500/40 bg-brand-500/15 text-brand-200"
                  : "border-white/10 text-slate-400 hover:border-white/20 hover:text-white"
              )}
            >
              {p}
            </Link>
          </span>
        ))}
        {page < totalPages && (
          <Link
            href={href(page + 1)}
            className="rounded-lg border border-white/10 px-3 py-1.5 text-[12px] text-slate-300 transition hover:border-white/20 hover:text-white"
          >
            Successiva
          </Link>
        )}
      </div>
    </div>
  );
}
