export function parseRepoSlug(slug: string): { owner: string; repo: string } {
  const match = /^([\w.-]+)\/([\w.-]+)$/.exec(slug.trim());
  if (!match) throw new Error(`Invalid repo slug: ${slug}`);
  return { owner: match[1], repo: match[2] };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function getRepoStars(
  slug: string,
  fetchFn: typeof fetch = fetch,
  maxAttempts = 3,
): Promise<number> {
  const { owner, repo } = parseRepoSlug(slug);
  const url = `https://api.github.com/repos/${owner}/${repo}`;
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchFn(url);
      if (res.status === 404) throw new Error(`Repo not found: ${slug}`);
      if (res.status >= 500) throw new Error(`Upstream error ${res.status}`);
      const body = (await res.json()) as { stargazers_count: number };
      return body.stargazers_count;
    } catch (err) {
      lastError = err;
      if (err instanceof Error && err.message.startsWith('Repo not found')) throw err;
      if (attempt < maxAttempts) await sleep(500 * 2 ** (attempt - 1));
    }
  }
  throw lastError;
}
