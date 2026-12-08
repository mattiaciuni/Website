import { discordOAuthConfig, discordOAuthError, startDiscordAuthorization } from "@/lib/discord-oauth";

export function GET(request: Request) {
  const config = discordOAuthConfig();
  if (!config) return discordOAuthError(request, "discord-config");
  if (new URL(request.url).origin !== config.origin) return discordOAuthError(request, "discord-origin");
  return startDiscordAuthorization(config);
}
