/** Returns a human-readable label for a SmartDiff role. */
export function roleLabel(role: string): string {
  const labels: Record<string, string> = {
    core: 'Core logic',
    tests: 'Tests',
    wiring: 'Wiring',
    docs: 'Docs',
    boilerplate: 'Boilerplate',
  };
  return labels[role] ?? role;
}
