// Minimal glob → RegExp for repo-relative POSIX paths.
// Supports: `**` (any number of path segments), `*` (within a segment), `?`, `{a,b}`.
// Written by hand because path.matchesGlob is still experimental in Node 22.

const cache = new Map();

export function globToRegExp(glob) {
  if (cache.has(glob)) return cache.get(glob);
  let re = '';
  let i = 0;
  let braceDepth = 0;
  while (i < glob.length) {
    const c = glob[i];
    if (c === '*') {
      if (glob[i + 1] === '*') {
        // `**/` matches zero or more whole segments; a trailing `**` matches everything.
        if (glob[i + 2] === '/') {
          re += '(?:[^/]*/)*';
          i += 3;
        } else {
          re += '.*';
          i += 2;
        }
      } else {
        re += '[^/]*';
        i += 1;
      }
    } else if (c === '?') {
      re += '[^/]';
      i += 1;
    } else if (c === '{') {
      braceDepth += 1;
      re += '(?:';
      i += 1;
    } else if (c === '}' && braceDepth > 0) {
      braceDepth -= 1;
      re += ')';
      i += 1;
    } else if (c === ',' && braceDepth > 0) {
      re += '|';
      i += 1;
    } else {
      re += c.replace(/[.+^$()|[\]\\]/g, '\\$&');
      i += 1;
    }
  }
  const compiled = new RegExp(`^${re}$`);
  cache.set(glob, compiled);
  return compiled;
}

export function matchGlob(path, glob) {
  return globToRegExp(glob).test(path);
}

export function matchAny(path, globs = []) {
  return globs.some((g) => matchGlob(path, g));
}
