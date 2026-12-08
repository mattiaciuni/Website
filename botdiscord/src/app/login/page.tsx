import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { discordOAuthConfig } from "@/lib/discord-oauth";
import { loginAction } from "./actions";

const ERRORS: Record<string, string> = {
  credenziali: "Email o password non validi, oppure account disattivato.",
  campi: "Compila email e password.",
  "discord-config": "L’accesso Discord non è configurato su questo ambiente.",
  "discord-origin": "Apri Riverside Management dall’indirizzo configurato per accedere tramite Discord.",
  "discord-state": "Sessione di accesso scaduta. Riprova.",
  "discord-annullato": "Accesso Discord annullato.",
  "discord-fallito": "Impossibile verificare l’account Discord. Riprova.",
  "discord-negato": "Questo account Discord non è associato a un account Management attivo.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect("/admin");
  const params = await searchParams;
  const discord = discordOAuthConfig();

  return (
    <div className="login-wrap">
      <main className="login-card management-login">
        <div className="login-workspace"><span className="workspace-mark" aria-hidden="true">R</span> Riverside Management</div>
        <h1>Accedi al gestionale</h1>
        <p className="sub">Accesso riservato agli account autorizzati.</p>
        {discord ? <a href="/api/auth/discord" className="btn primary login-discord">Continua con Discord <ArrowRight size={16} aria-hidden="true" /></a> : null}
        {params.error ? <p className="error-text" role="alert">{ERRORS[params.error] ?? "Accesso non riuscito."}</p> : null}
        <details className="login-local" open={!discord || ["campi", "credenziali"].includes(params.error ?? "") || undefined}>
          <summary>Accedi con email e password</summary>
          <form action={loginAction}>
          <div className="field" style={{ marginBottom: 12 }}>
            <label htmlFor="email">Email</label>
            <input id="email" name="email" type="email" autoComplete="username" required />
          </div>
          <div className="field" style={{ marginBottom: 16 }}>
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <button type="submit" className="btn primary">
            Accedi con email
          </button>
        </form>
        </details>
      </main>
    </div>
  );
}
