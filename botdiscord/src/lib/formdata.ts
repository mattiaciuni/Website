export function fdText(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export function fdOptional(formData: FormData, key: string): string | null {
  const value = fdText(formData, key);
  return value === "" ? null : value;
}

export function fdNumber(formData: FormData, key: string, fallback: number): number {
  const value = Number(formData.get(key));
  return Number.isFinite(value) ? value : fallback;
}

export function fdBool(formData: FormData, key: string): boolean {
  return formData.get(key) === "on" || formData.get(key) === "true";
}
