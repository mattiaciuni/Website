import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Badge, Card, Field, Notice, PageHeader } from "@/components/ui";
import { formatDateTime, MODULE_KEYS, MODULE_LABELS } from "@/lib/format";
import { saveLogChannelsAction, toggleModuleAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function ModulesPage() {
  await requireUser("discord.modules");
  const [configs, guild] = await Promise.all([
    db.moduleConfig.findMany(),
    db.discordGuild.findFirst({ orderBy: { updatedAt: "desc" } }),
  ]);
  const byKey = new Map(configs.map((config) => [config.key, config]));
  const keys = [...new Set([...MODULE_KEYS, ...configs.map((config) => config.key)])];

  const active = keys.filter((key) => byKey.get(key)?.enabled ?? true).length;

  return (
    <>
      <PageHeader
        title="Moduli"
        description="Ogni funzionalità del bot è indipendente: attivala o disattivala senza modificare il codice."
      />

      <Notice>
        {active} moduli attivi su {keys.length}. La disattivazione di un modulo interrompe immediatamente le relative automazioni
        (il bot ricarica la configurazione entro pochi secondi). Le categorie ticket collegate a un modulo disattivato non aprono nuovi ticket.
      </Notice>

      <Card title="Canali di log" description="Destinazione degli eventi registrati dal bot.">
        <form action={saveLogChannelsAction} className="form-grid">
          <Field label="Canale log generale">
            <input type="text" name="logChannelId" defaultValue={guild?.logChannelId ?? ""} placeholder="123456789012345678" />
          </Field>
          <Field label="Canale log moderazione" hint="Se vuoto usa il canale di log generale.">
            <input type="text" name="modLogChannelId" defaultValue={guild?.modLogChannelId ?? ""} placeholder="123456789012345678" />
          </Field>
          <div className="form-actions span-2">
            <button type="submit" className="btn primary">
              Salva canali
            </button>
            <span className="muted small">Gli eventi restano comunque salvati nel database e visibili nella sezione Log.</span>
          </div>
        </form>
      </Card>

      <Card tight>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Modulo</th>
                <th>Chiave</th>
                <th>Descrizione</th>
                <th>Ultimo aggiornamento</th>
                <th>Stato</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {keys.map((key) => {
                const config = byKey.get(key);
                const enabled = config?.enabled ?? true;
                return (
                  <tr key={key}>
                    <td>{MODULE_LABELS[key]?.label ?? key}</td>
                    <td className="mono-cell">{key}</td>
                    <td className="small muted">{MODULE_LABELS[key]?.description ?? "Modulo personalizzato"}</td>
                    <td className="num">{config ? formatDateTime(config.updatedAt) : "—"}</td>
                    <td>
                      <Badge tone={enabled ? "ok" : "neutral"}>{enabled ? "Attivo" : "Disattivo"}</Badge>
                    </td>
                    <td className="actions">
                      <form action={toggleModuleAction}>
                        <input type="hidden" name="key" value={key} />
                        <button type="submit" className="btn sm">
                          {enabled ? "Disattiva" : "Attiva"}
                        </button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
