import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Card, Field, Notice, PageHeader } from "@/components/ui";
import { saveWelcomeAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function WelcomePage() {
  await requireUser("discord.welcome");
  const config = await db.welcomeConfig.findUnique({ where: { id: "main" } });
  if (!config) notFound();

  return (
    <>
      <PageHeader
        title="Sistema benvenuto"
        description="Messaggi di ingresso e uscita, ruoli automatici, verifica e link al portale."
      />

      <Notice>
        Il messaggio di benvenuto viene inviato all&apos;ingresso con avatar, username, numero membro e pulsanti configurati qui.
        I ruoli iniziali vengono assegnati dal bot; le modifiche sono attive entro pochi secondi.
      </Notice>

      <Card title="Configurazione">
        <form action={saveWelcomeAction} className="form-grid">
          <Field label="Canale benvenuto">
            <input type="text" name="channelId" defaultValue={config.channelId ?? ""} placeholder="123456789012345678" />
          </Field>
          <Field label="Canale uscite">
            <input type="text" name="leaveChannelId" defaultValue={config.leaveChannelId ?? ""} placeholder="123456789012345678" />
          </Field>
          <Field label="Titolo embed">
            <input type="text" name="title" defaultValue={config.title} />
          </Field>
          <Field label="Colore embed (decimale)">
            <input type="number" name="color" defaultValue={config.color} />
          </Field>
          <Field label="Messaggio di benvenuto" span>
            <textarea name="message" defaultValue={config.message} rows={4} />
          </Field>
          <Field label="Informazioni whitelist" span>
            <textarea name="whitelistInfo" defaultValue={config.whitelistInfo} rows={2} />
          </Field>
          <Field label="Ruoli iniziali (ID separati da virgola)">
            <input type="text" name="initialRoleIds" defaultValue={config.initialRoleIds.join(", ")} />
          </Field>
          <Field label="Ruolo verificato">
            <input type="text" name="verifiedRoleId" defaultValue={config.verifiedRoleId ?? ""} />
          </Field>
          <Field label="Canale regolamento">
            <input type="text" name="rulesChannelId" defaultValue={config.rulesChannelId ?? ""} />
          </Field>
          <Field label="URL portale">
            <input type="text" name="portalUrl" defaultValue={config.portalUrl ?? ""} />
          </Field>
          <Field label="Etichetta pulsante portale">
            <input type="text" name="portalLabel" defaultValue={config.portalLabel} />
          </Field>
          <Field label="Etichetta pulsante verifica">
            <input type="text" name="verifyButtonLabel" defaultValue={config.verifyButtonLabel} />
          </Field>
          <Field label="Footer embed">
            <input type="text" name="footer" defaultValue={config.footer} />
          </Field>
          <Field label="Messaggio di uscita" span>
            <input type="text" name="leaveMessage" defaultValue={config.leaveMessage} />
          </Field>
          <div className="field span-2">
            <label>Opzioni</label>
            <label className="checkbox">
              <input type="checkbox" name="enabled" defaultChecked={config.enabled} /> Sistema benvenuto attivo
            </label>
            <label className="checkbox">
              <input type="checkbox" name="showAvatar" defaultChecked={config.showAvatar} /> Mostra avatar
            </label>
            <label className="checkbox">
              <input type="checkbox" name="showMemberCount" defaultChecked={config.showMemberCount} /> Mostra numero membro
            </label>
            <label className="checkbox">
              <input type="checkbox" name="verifyEnabled" defaultChecked={config.verifyEnabled} /> Pulsante verifica attivo
            </label>
          </div>
          <div className="form-actions span-2">
            <button type="submit" className="btn primary">
              Salva configurazione
            </button>
          </div>
        </form>
      </Card>
    </>
  );
}
