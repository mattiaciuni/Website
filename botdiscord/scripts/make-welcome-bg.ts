/**
 * Genera lo sfondo di default della card di benvenuto (anthracite, skyline, riflessi).
 * Uso: npx tsx scripts/make-welcome-bg.ts
 */
import { createCanvas } from "@napi-rs/canvas";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

async function main(): Promise<void> {
const WIDTH = 1400;
const HEIGHT = 600;
const HORIZON = Math.round(HEIGHT * 0.62);

let seed = 1337;
function random(): number {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}

const canvas = createCanvas(WIDTH, HEIGHT);
const ctx = canvas.getContext("2d");

// Cielo.
const sky = ctx.createLinearGradient(0, 0, 0, HORIZON);
sky.addColorStop(0, "#0b0d11");
sky.addColorStop(0.55, "#141b24");
sky.addColorStop(1, "#1d2836");
ctx.fillStyle = sky;
ctx.fillRect(0, 0, WIDTH, HORIZON);

// Bagliore all'orizzonte.
const glow = ctx.createRadialGradient(WIDTH * 0.74, HORIZON, 20, WIDTH * 0.74, HORIZON, 620);
glow.addColorStop(0, "rgba(77, 124, 240, 0.55)");
glow.addColorStop(0.45, "rgba(45, 76, 130, 0.22)");
glow.addColorStop(1, "rgba(11, 13, 17, 0)");
ctx.fillStyle = glow;
ctx.fillRect(0, 0, WIDTH, HORIZON);

// Skyline.
const buildings: { x: number; w: number; h: number; shade: string }[] = [];
let x = -20;
while (x < WIDTH + 40) {
  const width = 34 + Math.round(random() * 96);
  const height = 40 + Math.round(random() * (HORIZON * 0.55));
  buildings.push({ x, w: width, h: height, shade: random() > 0.5 ? "#0f151d" : "#121a24" });
  x += width + 6 + Math.round(random() * 22);
}
for (const building of buildings) {
  ctx.fillStyle = building.shade;
  ctx.fillRect(building.x, HORIZON - building.h, building.w, building.h);
  // Finestre illuminate.
  for (let wy = HORIZON - building.h + 12; wy < HORIZON - 14; wy += 16) {
    for (let wx = building.x + 8; wx < building.x + building.w - 10; wx += 14) {
      if (random() > 0.86) {
        ctx.fillStyle = random() > 0.7 ? "rgba(214, 226, 255, 0.5)" : "rgba(255, 220, 170, 0.38)";
        ctx.fillRect(wx, wy, 5, 7);
      }
    }
  }
}

// Acqua.
const water = ctx.createLinearGradient(0, HORIZON, 0, HEIGHT);
water.addColorStop(0, "#0e151d");
water.addColorStop(1, "#06080a");
ctx.fillStyle = water;
ctx.fillRect(0, HORIZON, WIDTH, HEIGHT - HORIZON);

// Riflessi verticali.
for (let i = 0; i < 60; i++) {
  const rx = random() * WIDTH;
  const ry = HORIZON + random() * (HEIGHT - HORIZON);
  const rh = 4 + random() * 26;
  ctx.fillStyle = random() > 0.6 ? "rgba(77, 124, 240, 0.10)" : "rgba(255, 255, 255, 0.04)";
  ctx.fillRect(rx, ry, 1.5, rh);
}

// Sfumatura diagonale per leggibilità del testo.
const veil = ctx.createLinearGradient(0, 0, WIDTH, 0);
veil.addColorStop(0, "rgba(9, 11, 14, 0.55)");
veil.addColorStop(0.55, "rgba(9, 11, 14, 0.2)");
veil.addColorStop(1, "rgba(9, 11, 14, 0.55)");
ctx.fillStyle = veil;
ctx.fillRect(0, 0, WIDTH, HEIGHT);

// Vignettatura.
const vignette = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, HEIGHT * 0.25, WIDTH / 2, HEIGHT / 2, WIDTH * 0.72);
vignette.addColorStop(0, "rgba(0,0,0,0)");
vignette.addColorStop(1, "rgba(0,0,0,0.55)");
ctx.fillStyle = vignette;
ctx.fillRect(0, 0, WIDTH, HEIGHT);

const directory = path.join(process.cwd(), "public", "welcome");
await mkdir(directory, { recursive: true });
const file = path.join(directory, "background.png");
await writeFile(file, await canvas.encode("png"));
console.log(`[welcome-bg] creato ${file}`);
}

main().catch((error) => {
  console.error("[welcome-bg]", error);
  process.exit(1);
});
