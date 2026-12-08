import { createCanvas, loadImage, type Image } from "@napi-rs/canvas";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { WelcomeCardConfig } from "@prisma/client";

export type WelcomeCardData = {
  displayName: string;
  username: string;
  avatarUrl?: string | null;
  guildName: string;
  memberCount: number;
};

const DEFAULT_BACKGROUND = "/welcome/background.png";

function resolveColor(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

/** Carica un'immagine da URL http, percorso pubblico (/...) o file locale. */
async function loadSource(source?: string | null): Promise<Image | null> {
  if (!source) return null;
  try {
    if (/^https?:\/\//i.test(source)) {
      const response = await fetch(source);
      if (!response.ok) return null;
      const buffer = Buffer.from(await response.arrayBuffer());
      return await loadImage(buffer);
    }
    const relative = source.startsWith("/") ? path.join(process.cwd(), "public", source) : source;
    const buffer = await readFile(relative);
    return await loadImage(buffer);
  } catch {
    return null;
  }
}

function circle(ctx: ReturnType<ReturnType<typeof createCanvas>["getContext"]>, x: number, y: number, radius: number) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.closePath();
}

function wrapText(
  ctx: ReturnType<ReturnType<typeof createCanvas>["getContext"]>,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
    if (lines.length >= 2) break;
  }
  if (current && lines.length < 3) lines.push(current);
  return lines;
}

/**
 * Genera la card PNG di benvenuto con sfondo, avatar, nome, icona server,
 * numero membro e testo configurabile dal pannello.
 */
export async function renderWelcomeCard(config: WelcomeCardConfig, data: WelcomeCardData): Promise<Buffer> {
  const width = Math.min(Math.max(config.width, 600), 1600);
  const height = Math.min(Math.max(config.height, 300), 800);
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const accent = resolveColor(config.accentColor, "#4d7cf0");
  const textColor = resolveColor(config.textColor, "#e8eaed");

  // Sfondo con copertura proporzionale.
  ctx.fillStyle = "#111214";
  ctx.fillRect(0, 0, width, height);
  const background = await loadSource(config.backgroundUrl || DEFAULT_BACKGROUND);
  if (background) {
    const scale = Math.max(width / background.width, height / background.height);
    const drawWidth = background.width * scale;
    const drawHeight = background.height * scale;
    ctx.drawImage(background, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  } else {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#15191f");
    gradient.addColorStop(1, "#0d0f12");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  // Velo scuro per leggibilità.
  const overlay = Math.min(Math.max(config.overlayOpacity, 0), 90) / 100;
  ctx.fillStyle = `rgba(12, 14, 17, ${overlay})`;
  ctx.fillRect(0, 0, width, height);

  // Barra di accento.
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 6, height);

  // Avatar circolare con anello.
  const avatarRadius = config.avatarSize / 2;
  const avatarCenterX = config.avatarX + avatarRadius;
  const avatarCenterY = config.avatarY + avatarRadius;
  const avatar = await loadSource(data.avatarUrl);
  ctx.save();
  circle(ctx, avatarCenterX, avatarCenterY, avatarRadius);
  ctx.clip();
  ctx.fillStyle = "#1d2024";
  ctx.fillRect(config.avatarX, config.avatarY, config.avatarSize, config.avatarSize);
  if (avatar) {
    ctx.drawImage(avatar, config.avatarX, config.avatarY, config.avatarSize, config.avatarSize);
  } else {
    ctx.fillStyle = accent;
    ctx.font = `bold ${Math.round(config.avatarSize * 0.38)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(data.displayName.slice(0, 2).toUpperCase(), avatarCenterX, avatarCenterY);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(avatarCenterX, avatarCenterY, avatarRadius, 0, Math.PI * 2);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.stroke();

  const textX = config.textX;
  const maxTextWidth = width - textX - 40;

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  // Nome del server / titolo alto.
  ctx.fillStyle = accent;
  ctx.font = `bold ${config.titleFontSize}px sans-serif`;
  ctx.fillText(config.title.toUpperCase().slice(0, 60), textX, config.titleY);

  // Titolo principale di benvenuto.
  ctx.fillStyle = textColor;
  ctx.font = `bold ${config.nameFontSize}px sans-serif`;
  ctx.fillText(data.displayName.slice(0, 32), textX, config.nameY);

  // Sottotitolo.
  ctx.fillStyle = resolveColor("#b9bfc7", "#b9bfc7");
  ctx.font = `${config.subtitleFontSize}px sans-serif`;
  const subtitle = config.subtitle.replaceAll("{user}", data.username).replaceAll("{name}", data.displayName);
  ctx.fillText(subtitle.slice(0, 90), textX, config.subtitleY);

  // Testo informativo con a capo.
  ctx.fillStyle = "#93989f";
  ctx.font = `${config.footerFontSize}px sans-serif`;
  const footer = config.footer.replaceAll("{user}", data.username).replaceAll("{name}", data.displayName);
  const lines = wrapText(ctx, footer, maxTextWidth);
  lines.forEach((line, index) => {
    ctx.fillText(line, textX, config.footerY + index * (config.footerFontSize + 6));
  });

  // Logo del server (in alto a destra).
  const logo = await loadSource(config.logoUrl);
  if (logo) {
    const logoSize = 72;
    ctx.save();
    circle(ctx, width - 56, 56, logoSize / 2);
    ctx.clip();
    ctx.drawImage(logo, width - 56 - logoSize / 2, 56 - logoSize / 2, logoSize, logoSize);
    ctx.restore();
  }

  // Badge numero membri.
  if (config.showMemberCount) {
    const label = config.memberCountLabel.replaceAll("{count}", data.memberCount.toLocaleString("it-IT"));
    ctx.font = "bold 16px sans-serif";
    const textWidth = ctx.measureText(label).width;
    const badgeWidth = textWidth + 28;
    const badgeHeight = 34;
    const badgeX = width - badgeWidth - 28;
    const badgeY = height - badgeHeight - 26;
    ctx.fillStyle = "rgba(17, 18, 20, 0.82)";
    ctx.beginPath();
    ctx.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, 6);
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = textColor;
    ctx.fillText(label, badgeX + 14, badgeY + 22);
  }

  return canvas.encode("png");
}
