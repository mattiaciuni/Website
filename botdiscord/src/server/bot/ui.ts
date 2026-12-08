import {
  ActionRowBuilder,
  ButtonBuilder,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type StringSelectMenuBuilder,
} from "discord.js";
import { BRAND_COLOR } from "./embeds";

/**
 * Design system per i pannelli Discord Components V2 (Riverside RP).
 *
 * I messaggi Components V2 non possono contenere `content`/`embeds`: testi e
 * pulsanti vivono dentro un `ContainerBuilder`. Questi helper centralizzano
 * accento, titoli, separatori e footer così tutti i pannelli restano coerenti.
 */

export const PANEL_FLAGS = MessageFlags.IsComponentsV2;

export type PanelPayload = {
  flags: MessageFlags.IsComponentsV2;
  components: ContainerBuilder[];
};

export function clamp(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Grassetto per le risposte di errore, anche quando il testo ha più righe. */
export function errorText(message: string): string {
  return message
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `**${line.trim().replace(/\*/g, "\\*")}**` : ""))
    .join("\n");
}

/** Testo semplice (markdown Discord supportato). */
export function text(content: string): TextDisplayBuilder {
  return new TextDisplayBuilder().setContent(clamp(content, 4000));
}

/** Titolo di sezione con heading markdown. */
export function heading(title: string): TextDisplayBuilder {
  return new TextDisplayBuilder().setContent(`## ${clamp(title, 256)}`);
}

/** Riga secondaria in stile discreto. */
export function subtext(content: string): TextDisplayBuilder {
  return new TextDisplayBuilder().setContent(clamp(`-# ${content}`, 4000));
}

export function separator(large = false): SeparatorBuilder {
  return new SeparatorBuilder()
    .setDivider(true)
    .setSpacing(large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small);
}

export function buttonRow(...buttons: ButtonBuilder[]): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
}

export function selectRow(select: StringSelectMenuBuilder): ActionRowBuilder<StringSelectMenuBuilder> {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select);
}

/** Container brandizzato con titolo, descrizione e immagine opzionale. */
export function panel(options: {
  title?: string;
  description?: string;
  /** `null` rimuove completamente la barra colorata laterale. */
  accentColor?: number | null;
  thumbnailUrl?: string;
  imageUrl?: string;
  /** Mostra l'immagine in cima, prima di titolo e descrizione. */
  imageFirst?: boolean;
}): ContainerBuilder {
  const container = new ContainerBuilder();
  if (options.accentColor !== null) {
    container.setAccentColor(options.accentColor ?? BRAND_COLOR);
  }

  if (options.imageFirst && options.imageUrl) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(options.imageUrl),
      ),
    );
  }

  if (options.title && options.thumbnailUrl) {
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(heading(options.title))
        .setThumbnailAccessory(
          new ThumbnailBuilder().setURL(options.thumbnailUrl),
        ),
    );
  } else if (options.title) {
    container.addTextDisplayComponents(heading(options.title));
  }

  if (options.description) {
    container.addTextDisplayComponents(text(options.description));
  }

  if (options.imageUrl && !options.imageFirst) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(
        new MediaGalleryItemBuilder().setURL(options.imageUrl),
      ),
    );
  }

  return container;
}

/** Aggiunge il footer brandizzato in fondo al container (da chiamare per ultimo). */
export function appendFooter(container: ContainerBuilder, label: string): ContainerBuilder {
  container.addSeparatorComponents(separator());
  container.addTextDisplayComponents(subtext(label));
  return container;
}

/** Payload pronto per `channel.send` / `message.edit`. */
export function v2Message(...containers: ContainerBuilder[]): PanelPayload {
  return { flags: PANEL_FLAGS, components: containers };
}

/** Variante effimera per risposte alle interazioni. */
export function v2Ephemeral(container: ContainerBuilder): {
  flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;
  components: ContainerBuilder[];
} {
  return {
    flags: PANEL_FLAGS | MessageFlags.Ephemeral,
    components: [container],
  };
}

/**
 * Cerca ricorsivamente un `customId` dentro i componenti di un messaggio.
 * Funziona con Action Row, Container e accessori delle Section di Components V2.
 */
export function hasComponentCustomId(components: readonly unknown[], customId: string): boolean {
  for (const component of components) {
    if (!component || typeof component !== "object") continue;
    const candidate = component as { customId?: unknown; components?: unknown; accessory?: unknown };
    if (candidate.customId === customId) return true;
    if (Array.isArray(candidate.components) && hasComponentCustomId(candidate.components, customId)) {
      return true;
    }
    if (candidate.accessory && hasComponentCustomId([candidate.accessory], customId)) return true;
  }
  return false;
}

/** Messaggio di servizio breve (esito operazione, avviso) in Components V2. */export function notice(
  body: string,
  options: { title?: string; accentColor?: number; tone?: "info" | "success" | "warning" | "danger" } = {},
): PanelPayload {
  const tones: Record<string, number> = {
    info: BRAND_COLOR,
    success: 0x2ecc71,
    warning: 0xf1c40f,
    danger: 0xe74c3c,
  };
  const container = new ContainerBuilder().setAccentColor(
    options.accentColor ?? tones[options.tone ?? "info"] ?? BRAND_COLOR,
  );
  if (options.title) container.addTextDisplayComponents(heading(options.title));
  container.addTextDisplayComponents(text(body));
  return v2Message(container);
}
