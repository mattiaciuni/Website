import { LogType, type Prisma } from "@prisma/client";

export function logFilters(params: URLSearchParams): Prisma.LogEntryWhereInput {
  const where: Prisma.LogEntryWhereInput = {};
  const type = Object.values(LogType).find((value) => value === params.get("type"));
  const q = params.get("q")?.trim().slice(0, 120);
  const actor = params.get("actor")?.trim().slice(0, 100);
  if (type) where.type = type;
  for (const key of ["source", "module", "outcome"] as const) {
    const value = params.get(key);
    if (value) where[key] = value.slice(0, 100);
  }
  if (actor) where.actorTag = { contains: actor, mode: "insensitive" };
  if (q) {
    const contains = { contains: q, mode: "insensitive" as const };
    where.OR = [{ description: contains }, { action: contains }, { actorTag: contains }, { targetTag: contains }, { targetId: contains }, { eventId: contains }];
  }
  const dates: Prisma.DateTimeFilter = {};
  for (const [key, boundary] of [["from", "gte"], ["to", "lt"]] as const) {
    const value = params.get(key);
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) continue;
    const date = new Date(`${value}T00:00:00`);
    if (Number.isNaN(date.getTime())) continue;
    if (key === "to") date.setDate(date.getDate() + 1);
    dates[boundary] = date;
  }
  if (Object.keys(dates).length) where.createdAt = dates;
  return where;
}

export function redactLogValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.slice(0, 30).map(redactLogValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).slice(0, 40).map(([key, item]) => [
      key, /token|password|passwd|secret|authorization|cookie|webhook|credential|api.?key|database.?url|connection.?string/i.test(key) ? "[omesso]" : redactLogValue(item),
    ]));
  }
  if (typeof value !== "string") return value;
  return value
    .replace(/\b(?:Bearer|Basic|Bot)\s+[a-z0-9._+/=-]{12,}/gi, "[omesso]")
    .replace(/(?:postgres(?:ql)?|mysql|redis|https?):\/\/[^/\s:]+:[^@\s]+@/gi, "[credenziali omesse]@")
    .replace(/https?:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/\S+/gi, "[webhook omesso]")
    .replace(/\b(?:token|password|passwd|secret|api.?key)[\s:=]+[^\s,;]+/gi, "[omesso]")
    .slice(0, 1600);
}
