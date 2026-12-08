import type { HTMLAttributes } from "react";
import { cn, type StatusTone } from "@/lib/utils";

const tones: Record<StatusTone, string> = {
  neutral: "border-slate-500/25 bg-slate-500/10 text-slate-300",
  info: "border-sky-500/25 bg-sky-500/10 text-sky-300",
  success: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  danger: "border-red-500/25 bg-red-500/10 text-red-300",
  brand: "border-brand-500/30 bg-brand-500/10 text-brand-200",
};

export function Badge({
  tone = "neutral",
  className,
  dot = false,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { tone?: StatusTone; dot?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide",
        tones[tone],
        className
      )}
      {...props}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />}
      {props.children}
    </span>
  );
}
