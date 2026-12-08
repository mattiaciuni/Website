/**
 * Genera i banner dei pannelli Riverside (skyline + wordmark).
 * Uso: npx tsx scripts/make-panel-banner.ts
 */
import { createCanvas } from "@napi-rs/canvas";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const WIDTH = 1400;
const HEIGHT = 520;
const HORIZON = Math.round(HEIGHT * 0.66);

/** Testo con spaziatura tra le lettere (per il wordmark). */
function drawSpacedText(
  ctx: ReturnType<ReturnType<typeof createCanvas>["getContext"]>,
  value: string,
  centerX: number,
  y: number,
  spacing: number,
): void {
  const widths = [...value].map((char) => ctx.measureText(char).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + spacing * (value.length - 1);
  let cursor = centerX - total / 2;
  for (let i = 0; i < value.length; i++) {
    ctx.fillText(value[i], cursor, y);
    cursor += widths[i] + spacing;
  }
}

async function renderBanner(options: {
  file: string;
  kicker: string;
  subtitle: string;
  seed: number;
  sunset?: boolean;
}): Promise<void> {
  let seed = options.seed;
  function random(): number {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  }

  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");

  // Cielo notturno.
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
  sky.addColorStop(0, options.sunset ? "#18082e" : "#080a0f");
  sky.addColorStop(0.55, options.sunset ? "#6d28d9" : "#111a27");
  sky.addColorStop(1, options.sunset ? "#fb923c" : "#1c2b40");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HORIZON);

  // Bagliore brand.
  const glow = ctx.createRadialGradient(WIDTH * 0.5, HORIZON, 30, WIDTH * 0.5, HORIZON, 760);
  glow.addColorStop(0, options.sunset ? "rgba(251, 146, 60, 0.85)" : "rgba(77, 124, 240, 0.55)");
  glow.addColorStop(0.45, options.sunset ? "rgba(236, 72, 153, 0.55)" : "rgba(45, 76, 130, 0.22)");
  glow.addColorStop(1, "rgba(8, 10, 15, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HORIZON);

  // Skyline.
  const buildings: { x: number; w: number; h: number; shade: string }[] = [];
  let x = -20;
  while (x < WIDTH + 40) {
    const width = 30 + Math.round(random() * 92);
    const height = 34 + Math.round(random() * (HORIZON * 0.6));
    buildings.push({ x, w: width, h: height, shade: random() > 0.5 ? "#0d131b" : "#101822" });
    x += width + 5 + Math.round(random() * 20);
  }
  for (const building of buildings) {
    ctx.fillStyle = building.shade;
    ctx.fillRect(building.x, HORIZON - building.h, building.w, building.h);
    for (let wy = HORIZON - building.h + 10; wy < HORIZON - 12; wy += 15) {
      for (let wx = building.x + 7; wx < building.x + building.w - 8; wx += 13) {
        if (random() > 0.87) {
          ctx.fillStyle = random() > 0.7 ? "rgba(214, 226, 255, 0.55)" : "rgba(255, 214, 160, 0.4)";
          ctx.fillRect(wx, wy, 4, 6);
        }
      }
    }
  }

  // Acqua.
  const water = ctx.createLinearGradient(0, HORIZON, 0, HEIGHT);
  water.addColorStop(0, "#0c121a");
  water.addColorStop(1, "#05070a");
  ctx.fillStyle = water;
  ctx.fillRect(0, HORIZON, WIDTH, HEIGHT - HORIZON);

  for (let i = 0; i < 70; i++) {
    const rx = random() * WIDTH;
    const ry = HORIZON + random() * (HEIGHT - HORIZON);
    const rh = 4 + random() * 28;
    ctx.fillStyle = random() > 0.6 ? "rgba(77, 124, 240, 0.12)" : "rgba(255, 255, 255, 0.045)";
    ctx.fillRect(rx, ry, 1.5, rh);
  }

  // Velo per leggibilità.
  const veil = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  veil.addColorStop(0, "rgba(6, 8, 12, 0.72)");
  veil.addColorStop(0.55, "rgba(6, 8, 12, 0.35)");
  veil.addColorStop(1, "rgba(6, 8, 12, 0.7)");
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Vignettatura.
  const vignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.2, WIDTH / 2, HEIGHT / 2, WIDTH * 0.72);
  vignette.addColorStop(0, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(0,0,0,0.62)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Barra accento inferiore.
  const bar = ctx.createLinearGradient(0, 0, WIDTH, 0);
  bar.addColorStop(0, "rgba(77, 124, 240, 0)");
  bar.addColorStop(0.5, "rgba(109, 155, 255, 0.95)");
  bar.addColorStop(1, "rgba(77, 124, 240, 0)");
  ctx.fillStyle = bar;
  ctx.fillRect(0, HEIGHT - 4, WIDTH, 4);

  // Kicker + wordmark.
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = options.sunset ? "#f5b5e4" : "rgba(109, 155, 255, 0.95)";
  ctx.font = "600 28px 'Segoe UI', sans-serif";
  drawSpacedText(ctx, options.kicker, WIDTH / 2, HEIGHT / 2 - 42, 10);

  const wordmark = ctx.createLinearGradient(0, HEIGHT / 2 - 20, 0, HEIGHT / 2 + 70);
  wordmark.addColorStop(0, "#ffffff");
  wordmark.addColorStop(1, options.sunset ? "#f6a0cd" : "#a9c1f5");
  ctx.fillStyle = wordmark;
  ctx.font = "800 96px 'Segoe UI', sans-serif";
  drawSpacedText(ctx, options.sunset ? "RIVERSIDE HUB" : "RIVERSIDE RP", WIDTH / 2, HEIGHT / 2 + 62, 6);

  ctx.fillStyle = "rgba(232, 234, 237, 0.55)";
  ctx.font = "400 22px 'Segoe UI', sans-serif";
  drawSpacedText(ctx, options.subtitle, WIDTH / 2, HEIGHT / 2 + 110, 6);

  const directory = path.join(process.cwd(), "public", "panels");
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, options.file);
  await writeFile(file, await canvas.encode("png"));
  console.log(`[panel-banner] creato ${file}`);
}

/** Sfondo minimale (linee sottili + bagliore brand) per la card di benvenuto. */
async function renderWelcomeBackground(output: string): Promise<void> {
  const width = 1400;
  const height = 560;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#06090f");
  background.addColorStop(0.5, "#0a121d");
  background.addColorStop(1, "#05070b");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.74, height * 0.16, 8, width * 0.74, height * 0.16, width * 0.72);
  glow.addColorStop(0, "rgba(77, 124, 240, 0.32)");
  glow.addColorStop(0.45, "rgba(77, 124, 240, 0.10)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.strokeStyle = "#8fb2ff";
  ctx.lineWidth = 1;
  for (let x = -height; x < width; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, height);
    ctx.lineTo(x + height, 0);
    ctx.stroke();
  }
  ctx.restore();

  const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.3, width / 2, height / 2, width * 0.7);
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(1, "rgba(0, 0, 0, 0.55)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "rgba(143, 178, 255, 0.18)";
  ctx.fillRect(0, height - 3, width, 1);

  const directory = path.join(process.cwd(), "public", "welcome");
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, output);
  await writeFile(file, await canvas.encode("png"));
  console.log(`[panel-banner] creato ${file}`);
}

/** Banner statico minimale di benvenuto (fallback quando la card dinamica è disattivata). */
async function renderWelcomeBanner(): Promise<void> {
  const width = 1400;
  const height = 400;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#06090f");
  background.addColorStop(0.55, "#0b131f");
  background.addColorStop(1, "#05070b");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width / 2, height * 0.62, 20, width / 2, height * 0.62, width * 0.62);
  glow.addColorStop(0, "rgba(77, 124, 240, 0.36)");
  glow.addColorStop(0.5, "rgba(77, 124, 240, 0.10)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.strokeStyle = "#8fb2ff";
  ctx.lineWidth = 1;
  for (let x = -height; x < width; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, height);
    ctx.lineTo(x + height, 0);
    ctx.stroke();
  }
  ctx.restore();

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(109, 155, 255, 0.95)";
  ctx.font = "600 24px 'Segoe UI', sans-serif";
  drawSpacedText(ctx, "BENVENUTO", width / 2, height / 2 - 34, 12);

  const wordmark = ctx.createLinearGradient(0, height / 2 - 10, 0, height / 2 + 70);
  wordmark.addColorStop(0, "#ffffff");
  wordmark.addColorStop(1, "#a9c1f5");
  ctx.fillStyle = wordmark;
  ctx.font = "800 84px 'Segoe UI', sans-serif";
  drawSpacedText(ctx, "RIVERSIDE RP", width / 2, height / 2 + 58, 5);

  ctx.fillStyle = "rgba(232, 234, 237, 0.55)";
  ctx.font = "400 20px 'Segoe UI', sans-serif";
  drawSpacedText(ctx, "COMMUNITY · ROLEPLAY", width / 2, height / 2 + 102, 7);

  const bar = ctx.createLinearGradient(0, 0, width, 0);
  bar.addColorStop(0, "rgba(77, 124, 240, 0)");
  bar.addColorStop(0.5, "rgba(109, 155, 255, 0.95)");
  bar.addColorStop(1, "rgba(77, 124, 240, 0)");
  ctx.fillStyle = bar;
  ctx.fillRect(0, height - 3, width, 3);

  const directory = path.join(process.cwd(), "public", "panels");
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, "benvenuto.png");
  await writeFile(file, await canvas.encode("png"));
  console.log(`[panel-banner] creato ${file}`);
}

async function main(): Promise<void> {
  const donationBanner = {
    file: "come-donare.png", kicker: "COME DONARE", subtitle: "SOSTIENI LA COMMUNITY",
    seed: 20260308, sunset: true,
  };
  if (process.argv.includes("--donazioni")) {
    await renderBanner(donationBanner);
    return;
  }
  const community = [
    { file: "riverside-media.png", kicker: "MEDIA", subtitle: "SCATTI DALLA CITTA", seed: 20260304 },
    { file: "riverside-foto-contest.png", kicker: "FOTO CONTEST", subtitle: "I TUOI SCATTI SUI NOSTRI SOCIAL", seed: 20260305 },
    { file: "riverside-richiesta-ruoli.png", kicker: "RICHIESTA RUOLI", subtitle: "ACCESSI E ORGANIZZAZIONI", seed: 20260306 },
    { file: "riverside-segnalazione-bug.png", kicker: "SEGNALAZIONE BUG", subtitle: "AIUTACI A MIGLIORARE RIVERSIDE", seed: 20260307 },
  ];
  if (!process.argv.includes("--fdo") && !process.argv.includes("--hub")) {
    for (const banner of community) await renderBanner({ ...banner, sunset: true });
  }
  if (process.argv.includes("--community")) return;
  await renderBanner({
    file: "comunicazioni-fdo.png",
    kicker: "COMUNICAZIONI FDO",
    subtitle: "GOVERNO / LSPD / EMS",
    seed: 20260303,
    sunset: true,
  });
  if (process.argv.includes("--fdo")) return;
  if (!process.argv.includes("--hub")) await renderBanner(donationBanner);
  const hub = {
    file: "riverside-hub.png",
    kicker: "INTERACTIVE MANAGEMENT SYSTEM",
    subtitle: "ONE CITY. ONE SYSTEM.",
    seed: 20260301,
    sunset: true,
  };
  await renderBanner(hub);
  await renderBanner({
    file: "modulo-whitelist.png",
    kicker: "WHITELIST",
    subtitle: "LA TUA STORIA INIZIA QUI",
    seed: 20260302,
    sunset: true,
  });
  if (process.argv.includes("--hub")) return;
  await renderBanner({
    file: "supporto-globale.png",
    kicker: "SUPPORTO GLOBALE",
    subtitle: "ASSISTENZA E SUPPORTO",
    seed: 20260214,
  });
  await renderBanner({
    file: "ticket-assistenza.png",
    kicker: "TICKET ASSISTENZA",
    subtitle: "APRI UNA RICHIESTA",
    seed: 20260216,
  });
  await renderBanner({
    file: "modulo-assistenza.png",
    kicker: "MODULO ASSISTENZA",
    subtitle: "RICHIEDI SUPPORTO",
    seed: 20260217,
  });
  await renderBanner({
    file: "recensioni-staff.png",
    kicker: "RECENSIONI STAFF",
    subtitle: "VALUTA IL TEAM",
    seed: 20260218,
  });
  await renderBanner({
    file: "bandi-candidature.png",
    kicker: "BANDI E CANDIDATURE",
    subtitle: "ATTIVITÀ E RUOLI",
    seed: 20260219,
  });
  await renderBanner({
    file: "richiesta-appuntamenti.png",
    kicker: "APPUNTAMENTI",
    subtitle: "EMS / LSPD / GOVERNO",
    seed: 20260220,
  });
  await renderBanner({
    file: "verifica-account.png",
    kicker: "VERIFICA ACCOUNT",
    subtitle: "ENTRA NELLA COMMUNITY",
    seed: 20260215,
  });
  await renderWelcomeBackground("background.png");
  await renderWelcomeBanner();
}

main().catch((error) => {
  console.error("[panel-banner]", error);
  process.exit(1);
});
