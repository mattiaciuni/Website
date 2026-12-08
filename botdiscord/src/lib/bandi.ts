export type BandoQuestion = {
  key: string;
  label: string;
  style: "short" | "long";
  required: boolean;
  section?: string;
};

export const FIELDS_PER_MODAL = 5;

export function parseBandoQuestions(value: unknown): BandoQuestion[] {
  if (!Array.isArray(value)) return [];
  const questions: BandoQuestion[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const label = String(row.label ?? "").trim();
    if (!label) continue;
    const key = String(row.key ?? "").replace(/[^a-zA-Z0-9_]/g, "") || `q${questions.length + 1}`;
    questions.push({
      key,
      label: label.slice(0, 100),
      style: String(row.style ?? "") === "long" ? "long" : "short",
      required: row.required !== false,
      section: row.section ? String(row.section).slice(0, 45) : undefined,
    });
  }
  return questions;
}

export function groupsOf<T>(items: T[], size = FIELDS_PER_MODAL): T[][] {
  const groups: T[][] = [];
  for (let index = 0; index < items.length; index += size) groups.push(items.slice(index, index + size));
  return groups;
}
