import { EmbedBuilder } from "discord.js";
import { brandName } from "./config";

export const BRAND_COLOR = 0x4d7cf0;

/** Embed minimale e uniforme con identità Riverside RP. */
export function brandEmbed(options: {
  title?: string;
  description?: string;
  color?: number;
  fields?: { name: string; value: string; inline?: boolean }[];
  footer?: string;
  thumbnail?: string;
}): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setColor(options.color ?? BRAND_COLOR)
    .setFooter({ text: options.footer ?? brandName() })
    .setTimestamp();
  if (options.title) embed.setTitle(options.title);
  if (options.description) embed.setDescription(options.description.slice(0, 4096));
  if (options.fields?.length) embed.addFields(options.fields);
  if (options.thumbnail) embed.setThumbnail(options.thumbnail);
  return embed;
}
