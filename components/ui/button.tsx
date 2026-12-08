import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "success" | "discord";
type Size = "sm" | "md" | "lg" | "icon";

const base =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950 disabled:pointer-events-none disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary:
    "bg-gradient-to-b from-brand-400 to-brand-600 text-white shadow-[0_10px_30px_-12px_rgba(47,141,255,.8)] hover:from-brand-300 hover:to-brand-500 hover:shadow-[0_14px_36px_-12px_rgba(47,141,255,.9)] active:translate-y-px",
  secondary:
    "border border-white/10 bg-white/[0.06] text-slate-100 hover:border-white/20 hover:bg-white/[0.09]",
  outline:
    "border border-brand-500/40 bg-brand-500/[0.06] text-brand-200 hover:border-brand-400/70 hover:bg-brand-500/15 hover:text-white",
  ghost: "text-slate-300 hover:bg-white/[0.06] hover:text-white",
  danger:
    "border border-red-500/30 bg-red-500/10 text-red-300 hover:border-red-400/50 hover:bg-red-500/20 hover:text-red-200",
  success:
    "border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400/50 hover:bg-emerald-500/20",
  discord:
    "bg-[#5865F2] text-white shadow-[0_10px_30px_-12px_rgba(88,101,242,.8)] hover:bg-[#4752c4] active:translate-y-px",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-3 text-[13px]",
  md: "h-10 px-4",
  lg: "h-12 px-6 text-[15px]",
  icon: "h-10 w-10",
};

export function buttonClass(options?: {
  variant?: Variant;
  size?: Size;
  className?: string;
}) {
  return cn(
    base,
    variants[options?.variant ?? "primary"],
    sizes[options?.size ?? "md"],
    options?.className
  );
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
};

export function Button({ className, variant = "primary", size = "md", type, ...props }: ButtonProps) {
  return (
    <button type={type ?? "button"} className={buttonClass({ variant, size, className })} {...props} />
  );
}
