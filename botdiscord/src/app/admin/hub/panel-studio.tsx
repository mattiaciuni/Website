"use client";

import { GripVertical, Image, LayoutTemplate, Monitor, Smartphone } from "lucide-react";
import { useState } from "react";
import { HUB_BANNERS, type HubArea, type HubTemplate } from "@/lib/hub-template";
import { saveHubPanelAction } from "./actions";

type Props = {
  initial: HubTemplate;
  channel: string;
  version: number;
  publishedVersion: number | null;
  messageUrl: string | null;
  status: string;
  error?: string | null;
};
const labels = {
  DRAFT: "Bozza", PENDING: "In coda", SYNCED: "Sincronizzato", PUBLISHED: "Pubblicato", ERROR: "Errore",
} as Record<string, string>;

export function PanelStudio({ initial, channel: initialChannel, version, publishedVersion, messageUrl, status, error }: Props) {
  const [draft, setDraft] = useState(initial);
  const [channel, setChannel] = useState(initialChannel);
  const [selected, setSelected] = useState<"general" | HubArea>("general");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [dragged, setDragged] = useState<HubArea | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const dirty = channel !== initialChannel || JSON.stringify(draft) !== JSON.stringify(initial);
  const ordered = [...draft.areas].sort((a, b) => a.position - b.position);

  function update<K extends keyof HubTemplate>(key: K, value: HubTemplate[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }
  function updateArea(key: HubArea, changes: Partial<HubTemplate["areas"][number]>) {
    setDraft((current) => ({ ...current, areas: current.areas.map((area) => area.key === key ? { ...area, ...changes } : area) }));
  }
  function reorder(target: HubArea) {
    if (!dragged || dragged === target) return;
    const from = ordered.findIndex((area) => area.key === dragged);
    const to = ordered.findIndex((area) => area.key === target);
    const [item] = ordered.splice(from, 1);
    ordered.splice(to, 0, item);
    update("areas", ordered.map((area, index) => ({ ...area, position: index })));
    setDragged(null);
  }

  async function save(form: FormData) {
    setFeedback("");
    if (!/^\d{17,20}$/.test(channel) || !/^\d{17,20}$/.test(draft.streamerRoleId)) {
      setSelected("general");
      setFeedback("Controlla gli ID del canale e del ruolo Streamer.");
      return;
    }
    if (!draft.title.trim() || !draft.tagline.trim() || !draft.intro.trim()) {
      setSelected("general");
      setFeedback("Compila titolo, sottotitolo e descrizione.");
      return;
    }
    if (!draft.areas.some((area) => area.visible)) {
      setFeedback("Lascia visibile almeno un’area.");
      return;
    }
    setSaving(true);
    try {
      await saveHubPanelAction(form);
      setFeedback(messageUrl ? "Modifiche salvate. Attendi la sincronizzazione Discord." : "Configurazione salvata.");
    } catch (issue) {
      const message = issue instanceof Error ? issue.message : "";
      setFeedback(message && !message.includes("Server Components render") ? message : "Impossibile salvare. Verifica gli ID o ricarica la configurazione.");
    } finally { setSaving(false); }
  }
  return <section className="studio" id="panel-studio" aria-labelledby="panel-studio-title">
    <form action={save}>
      <input type="hidden" name="version" value={version} />
      <div className="studio-toolbar">
        <div><h2 id="panel-studio-title">Panel Studio</h2><p className="small muted">{labels[status] ?? status} · Versione {version} · Pubblicata {publishedVersion ?? "—"}</p></div>
        <div className="row">
          {messageUrl ? <a href={messageUrl} className="btn sm" target="_blank" rel="noreferrer">Messaggio originale</a> : null}
          <button type="button" className="btn sm" disabled={!dirty || saving} onClick={() => { setDraft(initial); setChannel(initialChannel); setFeedback(""); }}>Ripristina bozza</button>
          <button className="btn primary" name="mode" value="save" disabled={saving}>{saving ? "Salvataggio…" : messageUrl ? "Salva e sincronizza" : "Salva bozza"}</button>
        </div>
      </div>
      <div className="studio-grid">
        <div className="studio-tree">
          <p className="studio-label">Componenti</p>
          <button type="button" className="btn ghost" aria-pressed={selected === "general"} onClick={() => setSelected("general")}><LayoutTemplate size={15} /> Pannello</button>
          {ordered.map((area) => <button key={area.key} type="button" className="btn ghost" draggable
            aria-pressed={selected === area.key} onClick={() => setSelected(area.key)}
            onDragStart={(event) => { setDragged(area.key); event.dataTransfer.setData("text/plain", area.key); }}
            onDragOver={(event) => { if (dragged) event.preventDefault(); }}
            onDragEnd={() => setDragged(null)} onDrop={(event) => { event.preventDefault(); reorder(area.key); }}>
            <GripVertical size={14} /> <span>{area.label || area.key}</span>
          </button>)}
        </div>
        <div className="studio-canvas">
          <div className="row studio-view">
            <p className="studio-label">Anteprima Discord</p>
            <button type="button" className="btn ghost icon-button" aria-label="Anteprima desktop" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}><Monitor size={15} /></button>
            <button type="button" className="btn ghost icon-button" aria-label="Anteprima mobile" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}><Smartphone size={15} /></button>
            <select aria-label="Tema anteprima" value={theme} onChange={(event) => setTheme(event.target.value === "light" ? "light" : "dark")}><option value="dark">Scuro</option><option value="light">Chiaro</option></select>
          </div>
          <div className="discord-preview" data-theme={theme} data-device={device} style={{ borderInlineStartColor: draft.color }}>
            <img src={`/panels/${draft.banner}`} alt="" width={1000} height={300} />
            <div className="discord-preview-body">
              <h3>{draft.title}</h3><p><strong>{draft.tagline}</strong></p><p>{draft.intro}</p>
              {ordered.filter((area) => area.visible).map((area) => <div key={area.key} className="discord-preview-area">
                <div><strong>{area.label}</strong><p>{area.description}</p></div>
                <span>{area.button}</span>
              </div>)}
              {draft.footer ? <small>{draft.footer}</small> : null}
            </div>
          </div>
        </div>
        <div className="studio-inspector">
          <p className="studio-label">Proprietà</p>
          <div className="studio-fields" hidden={selected !== "general"}>
            <label>Titolo<input name="title" value={draft.title} maxLength={80} onChange={(event) => update("title", event.target.value)} /></label>
            <label>Sottotitolo<input name="tagline" value={draft.tagline} maxLength={150} onChange={(event) => update("tagline", event.target.value)} /></label>
            <label>Descrizione<textarea name="intro" value={draft.intro} maxLength={850} onChange={(event) => update("intro", event.target.value)} /></label>
            <label>Footer<input name="footer" value={draft.footer} maxLength={100} onChange={(event) => update("footer", event.target.value)} /></label>
            <label><span className="row"><Image size={14} /> Banner</span><select name="banner" value={draft.banner} onChange={(event) => {
              const banner = HUB_BANNERS.find((file) => file === event.target.value);
              if (banner) update("banner", banner);
            }}>{HUB_BANNERS.map((file) => <option key={file}>{file}</option>)}</select></label>
            <label className="row">Colore <input type="color" name="color" value={draft.color} onChange={(event) => update("color", event.target.value)} /></label>
            <label>Canale Discord<input name="channelId" value={channel} readOnly={Boolean(messageUrl)} onChange={(event) => setChannel(event.target.value)} /></label>
            <label>Ruolo Streamer (ID)<input name="streamerRoleId" value={draft.streamerRoleId} onChange={(event) => update("streamerRoleId", event.target.value)} /></label>
            <label className="checkbox"><input type="checkbox" name="readOnly" checked={draft.readOnly} onChange={(event) => update("readOnly", event.target.checked)} /> Blocca scrittura per @everyone</label>
          </div>
          {draft.areas.map((area) => <div className="studio-fields" key={area.key} hidden={selected !== area.key}>
            <label>Titolo<input name={`${area.key}.label`} value={area.label} maxLength={65} onChange={(event) => updateArea(area.key, { label: event.target.value })} /></label>
            <label>Descrizione<textarea name={`${area.key}.description`} value={area.description} maxLength={210} onChange={(event) => updateArea(area.key, { description: event.target.value })} /></label>
            <label>Pulsante<input name={`${area.key}.button`} value={area.button} maxLength={50} onChange={(event) => updateArea(area.key, { button: event.target.value })} /></label>
            <label>Posizione<input name={`${area.key}.position`} type="number" value={area.position} min={0} max={20} onChange={(event) => updateArea(area.key, { position: Math.min(20, Math.max(0, Number(event.target.value))) })} /></label>
            <label className="checkbox"><input name={`${area.key}.visible`} type="checkbox" checked={area.visible} onChange={(event) => updateArea(area.key, { visible: event.target.checked })} /> Visibile</label>
          </div>)}
        </div>
      </div>
      <div className="studio-footer">
        <div role="status">{feedback || (dirty ? "Modifiche non salvate" : "")}</div>
        {error ? <p className="error-text">{error}</p> : null}
        {!messageUrl || status === "ERROR" ? <details className="disclosure">
          <summary>{messageUrl ? "Ripristino pubblicazione" : "Pubblica su Discord"}</summary>
          <div className="disclosure-body row"><span>{messageUrl ? "Se il messaggio è stato eliminato, il bot ne creerà uno nuovo." : "Il pannello verrà pubblicato nel canale Discord configurato."}</span>
            <button className="btn" name="mode" value="publish" disabled={saving}>Conferma pubblicazione</button></div>
        </details> : null}
      </div>
    </form>
  </section>;
}
