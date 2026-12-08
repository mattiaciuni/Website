export const config = {
  appUrl: (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, ""),
  sessionSecret: process.env.SESSION_SECRET || "",
  isProd: process.env.NODE_ENV === "production",
  devLoginEnabled:
    process.env.ALLOW_DEV_LOGIN === "true" && process.env.NODE_ENV !== "production",

  discord: {    clientId: process.env.DISCORD_CLIENT_ID || "",
    clientSecret: process.env.DISCORD_CLIENT_SECRET || "",
    redirectUri:
      process.env.DISCORD_REDIRECT_URI ||
      `${(process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "")}/api/auth/discord/callback`,
    scopes: process.env.DISCORD_OAUTH_SCOPES || "identify email guilds",
    botToken: process.env.DISCORD_BOT_TOKEN || "",
    guildId: process.env.DISCORD_GUILD_ID || "",
    requiredRoleIds: (process.env.DISCORD_REQUIRED_ROLE_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    memberRoleId: process.env.DISCORD_MEMBER_ROLE_ID || "",
    whitelistRoleId: process.env.DISCORD_WHITELIST_ROLE_ID || "",
    founderIds: (process.env.FOUNDER_DISCORD_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  },

  webhooks: {
    admin: process.env.DISCORD_WEBHOOK_ADMIN || "",
    applications: process.env.DISCORD_WEBHOOK_APPLICATIONS || "",
    whitelist: process.env.DISCORD_WEBHOOK_WHITELIST || "",
    ems: process.env.DISCORD_WEBHOOK_EMS || "",
    lspd: process.env.DISCORD_WEBHOOK_LSPD || "",
  },

  uploads: {
    dir: process.env.UPLOAD_DIR || "storage/uploads",
    maxMb: Number(process.env.MAX_UPLOAD_MB || 8),
  },

  rateLimit: {
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
    max: Number(process.env.RATE_LIMIT_MAX || 60),
  },

  steamHexPattern: new RegExp(
    process.env.STEAM_HEX_REGEX || "^(steam:)?(0x)?[0-9a-fA-F]{8,17}$"
  ),

  community: {
    invite: process.env.DISCORD_INVITE_URL || "",
    email: process.env.CONTACT_EMAIL || "staff@riversiderp.it",
    instagram: process.env.INSTAGRAM_URL || "",
    tiktok: process.env.TIKTOK_URL || "",
    youtube: process.env.YOUTUBE_URL || "",
    twitch: process.env.TWITCH_URL || "",
  },
};

export const discordOAuthConfigured = Boolean(
  config.discord.clientId && config.discord.clientSecret
);

export const discordBotConfigured = Boolean(
  config.discord.botToken && config.discord.guildId
);
