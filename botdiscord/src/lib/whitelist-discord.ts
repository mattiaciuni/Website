export const WHITELIST_FORM_CHANNEL_ID = "1579487314600526030";
export const WHITELIST_FORUM_ID = "1579921450310303926";
export const WHITELIST_STAFF_PANEL_ID = "1579922293516148897";
export const WHITELIST_MANAGER_ROLE_ID = "1579487312004259898";
export const WHITELIST_STAFF_ROLE_ID = "1579487312004259894";
export const WHITELIST_REJECTED_ROLE_ID = "1579487311987609608";
export const WHITELIST_POSTPONED_ROLE_ID = "1579487311996002324";

export function steamProfileLink(input: string): string | null {
  try {
    const url = new URL(input.trim());
    if (url.protocol !== "https:" || url.host !== "steamcommunity.com" || url.username || url.password) return null;
    if (!/^\/(?:profiles\/\d{17}|id\/[\w-]{2,64})\/?$/.test(url.pathname)) return null;
    return `https://steamcommunity.com${url.pathname.replace(/\/$/, "")}`;
  } catch {
    return null;
  }
}
