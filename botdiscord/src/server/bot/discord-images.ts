import { AttachmentBuilder, type Attachment } from "discord.js";

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const jpegSignature = Buffer.from([255, 216, 255]);

export async function discordImage(attachment: Pick<Attachment, "url" | "size">, name: string) {
  const url = new URL(attachment.url);
  if (url.protocol !== "https:" || !["cdn.discordapp.com", "media.discordapp.net"].includes(url.host)
    || url.username || url.password || !/^\/(?:ephemeral-)?attachments\//.test(url.pathname)) {
    throw new Error("L’allegato Discord non è valido. Ricarica l’immagine dal modulo.");
  }
  if (attachment.size > MAX_IMAGE_BYTES) throw new Error("L’immagine supera 6 MB.");
  const response = await fetch(url, { signal: AbortSignal.timeout(6000), redirect: "error" });
  if (!response.ok || !response.body) throw new Error("Non è stato possibile leggere l’immagine.");
  const chunks: Buffer[] = [];
  let bytes = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_IMAGE_BYTES) {
        await reader.cancel();
        throw new Error("L’immagine supera 6 MB.");
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock(); }
  const buffer = Buffer.concat(chunks);
  // Gli upload dei moduli possono arrivare senza contentType: conta la firma del file.
  let extension: string;
  if (buffer.subarray(0, 8).equals(pngSignature)) extension = "png";
  else if (buffer.subarray(0, 3).equals(jpegSignature)) extension = "jpg";
  else if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") extension = "webp";
  else throw new Error("Formato non supportato: scegli un’immagine PNG, JPEG o WebP.");
  return new AttachmentBuilder(buffer, { name: `${name}.${extension}` });
}
