/** The repo coordinates the conventions use case needs. */
export interface RepoCoordsView {
  id: string;
  owner: string;
  name: string;
}

/** The slice of the repo-intel index state exposed to the conventions use case. */
export interface IndexView {
  status: 'full' | 'partial' | 'degraded' | 'failed';
  degraded?: boolean;
  degradedReason?: string;
  reason?: string;
}
