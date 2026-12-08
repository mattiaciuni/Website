// Tipi condivisi tra bot Discord e pannello web (solo tipi: nessun runtime).

export type FieldStyle = "short" | "long";

export type TicketField = {
  key: string;
  label: string;
  style: FieldStyle;
  required: boolean;
  placeholder?: string;
  maxLength?: number;
};

export type TicketReason = {
  label: string;
  value: string;
};

export type FormQuestion = {
  key: string;
  label: string;
  style: FieldStyle;
  required: boolean;
  placeholder?: string;
  maxLength?: number;
};

/** Discord accetta al massimo 5 input per modal. */
export const FIELDS_PER_MODAL = 5;

export function parseFields(value: unknown): TicketField[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is TicketField => {
    if (!item || typeof item !== "object") return false;
    const field = item as Record<string, unknown>;
    return typeof field.key === "string" && typeof field.label === "string";
  });
}

export function parseReasons(value: unknown): TicketReason[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is TicketReason => {
    if (!item || typeof item !== "object") return false;
    const reason = item as Record<string, unknown>;
    return typeof reason.label === "string" && typeof reason.value === "string";
  });
}

export function parseQuestions(value: unknown): FormQuestion[] {
  return parseFields(value) as FormQuestion[];
}

export function normalizeKey(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}
