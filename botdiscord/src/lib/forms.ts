import type { FormQuestion, TicketField, TicketReason } from "./discord-types";
import { normalizeKey } from "./discord-types";

/**
 * Formato editor (una riga per campo):
 *   chiave | Etichetta | short|long | obbligatorio
 * Il quarto valore è facoltativo (default: obbligatorio).
 */
export function parseFieldsText(text: string): TicketField[] {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const fields: TicketField[] = [];
  for (const line of lines) {
    const [rawKey, rawLabel, rawStyle, rawRequired] = line.split("|").map((part) => part.trim());
    const label = (rawLabel || rawKey || "").trim();
    if (!label) continue;
    let key = normalizeKey(rawKey || label) || "campo";
    while (seen.has(key)) key = `${key}_2`;
    seen.add(key);
    fields.push({
      key,
      label: label.slice(0, 45),
      style: (rawStyle || "").toLowerCase() === "long" ? "long" : "short",
      required: (rawRequired || "si").toLowerCase() !== "no",
    });
  }
  return fields;
}

export function fieldsToText(fields: TicketField[]): string {
  return fields
    .map((field) => `${field.key} | ${field.label} | ${field.style} | ${field.required ? "si" : "no"}`)
    .join("\n");
}

/** Formato editor motivazioni: `Etichetta | valore` */
export function parseReasonsText(text: string): TicketReason[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [label, value] = line.split("|").map((part) => part.trim());
      return { label: (label || "").slice(0, 100), value: normalizeKey(value || label || "") || "altro" };
    })
    .filter((reason) => reason.label.length > 0);
}

export function reasonsToText(reasons: TicketReason[]): string {
  return reasons.map((reason) => `${reason.label} | ${reason.value}`).join("\n");
}

/** Formato editor domande: `chiave | Etichetta | short|long | obbligatorio | lunghezza_max` */
export function parseQuestionsText(text: string): FormQuestion[] {
  const fields = parseFieldsText(text);
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const limits = new Map<string, number>();
  lines.forEach((line, index) => {
    const parts = line.split("|").map((part) => part.trim());
    const limit = Number(parts[4]);
    if (Number.isFinite(limit) && limit > 0) {
      const key = fields[index]?.key;
      if (key) limits.set(key, Math.min(limit, 4000));
    }
  });
  return fields.map((field) => ({ ...field, maxLength: limits.get(field.key) ?? 400 }));
}

export function questionsToText(questions: FormQuestion[]): string {
  return questions
    .map((q) => `${q.key} | ${q.label} | ${q.style} | ${q.required ? "si" : "no"} | ${q.maxLength ?? 400}`)
    .join("\n");
}

export function splitIds(input: string): string[] {
  return [...new Set(input.split(/[,\s]+/).map((value) => value.trim()).filter(Boolean))];
}
