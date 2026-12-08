import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn("input-base", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn("input-base min-h-[110px] resize-y leading-relaxed", className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "input-base appearance-none bg-[url('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20width%3D%2216%22%20height%3D%2216%22%20fill%3D%22none%22%20stroke%3D%22%2394a3b8%22%20stroke-width%3D%221.8%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20d%3D%22m6%209%206%206%206-6%22/%3E%3C/svg%3E')] bg-[right_0.85rem_center] bg-no-repeat pr-10",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Field({
  label,
  hint,
  error,
  required,
  htmlFor,
  children,
  className,
}: {
  label?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label && (
        <label className="label-base" htmlFor={htmlFor}>
          {label}
          {required && <span className="ml-1 text-brand-400">*</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">{hint}</p>}
      {error && <p className="mt-1.5 text-[12px] font-medium text-red-400">{error}</p>}
    </div>
  );
}

export function Checkbox({
  label,
  description,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: string }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5 transition hover:border-white/15 hover:bg-white/[0.04]",
        className
      )}
    >
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/20 bg-ink-900 accent-brand-500"
        {...props}
      />
      <span className="text-[13px] leading-relaxed text-slate-300">
        {label}
        {description && <span className="mt-0.5 block text-[12px] text-slate-500">{description}</span>}
      </span>
    </label>
  );
}

export function FormGrid({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("grid gap-5 sm:grid-cols-2", className)}>{children}</div>;
}

export function FormSection({
  title,
  description,
  step,
  children,
}: {
  title: string;
  description?: string;
  step?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-5">
      <div className="flex items-start gap-3">
        {step && (
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-brand-500/30 bg-brand-500/10 text-[12px] font-bold text-brand-300">
            {step}
          </span>
        )}
        <div>
          <h2 className="text-[15px] font-semibold text-white">{title}</h2>
          {description && <p className="mt-0.5 text-[13px] leading-relaxed text-slate-400">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}
