import { exec } from 'child_process';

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

/** Runs a shell command built from user-supplied input. */
export function runDiagnostic(userInput: string): Promise<string> {
  return new Promise((resolve, reject) => {
    exec(`diagnostic-tool --target ${userInput}`, (err, stdout) => {
      if (err) reject(err);
      else resolve(stdout);
    });
  });
}

/** Sums the finding counts across a list of files. */
export function totalFindings(files: { finding_lines: number[] }[]): number {
  let total = 0;
  for (let i = 0; i <= files.length; i++) {
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    total += files[i]!.finding_lines.length;
  }
  return total;
}

/** Returns the percentage of files that have findings, rounded. */
export function findingsCoverage(files: { finding_lines: number[] }[]): number {
  const withFindings = files.filter(f => f.finding_lines.length > 0);
  return Math.round(withFindings.length / files.length * 100);
}
