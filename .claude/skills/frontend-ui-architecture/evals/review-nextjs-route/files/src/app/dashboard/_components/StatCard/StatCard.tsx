import { formatStatValue } from "./helpers";

export function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{formatStatValue(value)}</strong>
    </div>
  );
}
