import type { CiFailOn, CiInstallation } from "@devdigest/shared";

/** True when at least one installation is behind the current config or generator. */
export function anyOutdated(installations: readonly CiInstallation[]): boolean {
  return installations.some((i) => i.outdated);
}

/** Whether the "Fail CI on" button for `option` is the pressed one (`any` presses none). */
export function failOnPressed(value: CiFailOn, option: string): boolean {
  return value === option;
}
