import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001";
const isDev = process.env.NODE_ENV !== "production";
/**
 * Build output folder. `scripts/e2e.sh` sets `.next-e2e` so the hermetic
 * `next dev` (API :3101) never overwrites the dev server's compiled pages in
 * `.next` (API :3001): Next inlines NEXT_PUBLIC_API_BASE into those files.
 */
const DIST_DIR = process.env.NEXT_DIST_DIR || ".next";

/**
 * S4 (security hardening) — the page renders untrusted markdown
 * (LLM rationale, PR comments, repo docs). `img-src` and `connect-src` close
 * the channel an injected `<img>`/fetch would use to send data off-box.
 *
 * `script-src`/`style-src` are deliberately not restricted here: Next's dev
 * server needs `'unsafe-eval'` and mermaid injects inline styles, so a strict
 * script policy needs nonces and is a separate change.
 */
const csp = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  // `ws:` only in dev, for Next's HMR socket.
  `connect-src 'self' ${API_BASE}${isDev ? " ws:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  // Keep inline/eval scripts working (see above) while still pinning origin.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
].join("; ");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  distDir: DIST_DIR,
  env: {
    NEXT_PUBLIC_API_BASE: API_BASE,
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
