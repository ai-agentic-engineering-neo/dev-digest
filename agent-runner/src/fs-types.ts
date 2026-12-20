/** The narrow `node:fs` call shapes the runner actually uses, so injected
 *  test doubles need no casts. `readFileSync` / `readdirSync` satisfy both. */
export type ReadTextFile = (path: string, encoding: 'utf8') => string;
export type ReadDirNames = (dir: string) => string[];
