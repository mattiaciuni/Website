import type { Prisma } from "@prisma/client";

/** Cast esplicito per i campi Json di Prisma. */
export function json(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}
