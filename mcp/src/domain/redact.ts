/**
 * Redact local paths from outgoing text: any token containing `.devdigest`
 * (secrets, caches, clones) and the user's home directory. `homeDir` is a
 * parameter so this stays pure.
 */
export function redact(text: string, homeDir: string): string {
  let out = text.replace(/[^\s"'`<>()]*\.devdigest[^\s"'`<>()]*/g, '<redacted-path>');
  const home = homeDir.replace(/[\\/]+$/, '');
  if (home.length > 1) out = out.split(home).join('<home>');
  return out;
}
