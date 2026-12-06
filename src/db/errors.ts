/** True if `err` (or its cause — Drizzle wraps driver errors) is a Postgres unique violation. */
export function isUniqueViolation(err: unknown, constraintHint?: string): boolean {
  for (let e: unknown = err; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    const { code, constraint, constraint_name, message } = e as Record<string, string | undefined>;
    if (code === "23505") {
      if (!constraintHint) return true;
      const name = constraint ?? constraint_name ?? message ?? "";
      return name.includes(constraintHint);
    }
  }
  return false;
}
