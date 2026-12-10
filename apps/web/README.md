## Getting Started

UI language values are loaded by locale from `src/i18n/additional-resources.ts`.
The eager registry contains only locale metadata and import functions. English
fallback stays synchronous; Dutch and the generated drafts each have a dynamic
import boundary containing their catalogs and wording/preset overlays.

The root layout preloads only the cookie-selected locale and sends serializable
data to `WebI18nProvider`. `useWebUiResources` / `useWebExhibitionResources` forward
the same initial data to child editors, preserving translated SSR and hydration.
Later language changes load through the shared public runtime and retain the
current interface until validation succeeds. Failed loads can be retried.

`src/i18n/coverage.json` gates the locale picker without loading message values.
After catalog changes run `pnpm i18n:coverage:write`; CI runs `pnpm i18n:coverage`
to reject stale metadata and validate all base/profile/exhibition layers.
The existing deployment locale/profile environment settings still constrain choices.
For an on-demand check, `pnpm i18n:payload` checks initial chunk membership and
produces compressed payload measurements. It is not an additional CI gate;
ordinary development continues using the existing server.

### Release approvals

Set up a local D1 database and an operator password, then start the review server from the repository root.

```sh
node apps/web/scripts/setup-release-approvals.mjs 'choose-a-local-password'
NEXT_DEV_WRANGLER_ENV=development NEXT_DIST_DIR=.next-approvals pnpm --filter web exec next dev --port 3100
```

Open `http://localhost:3100/admin/editor-releases` in Chrome. The setup script writes the
verifier and session key to the ignored `apps/web/.dev.vars.development` and applies the
migration to local D1. Keep release approval secrets in the environment-specific file. The shared
`apps/web/.dev.vars` is tracked. Rerunning setup rotates the signing key and preserves approval history.
The public feed is at `/api/editor/approvals/feed`. A reader that checks the envelope's deployment ID
adds `?deploymentId=<its id>`. The reviewer name and notes entered on approval are public in this feed.

For a deployed environment, configure a dedicated `RELEASE_APPROVALS_DB` D1 binding in that
environment's Wrangler configuration and apply the migration to that database before enabling
the service. Use a different database and secrets for each environment. A preview without these
bindings shows the admin page as unconfigured and serves HTTP 503 for the feed.

Generate the two Worker secrets using the same script with `--secrets-only`. For example,
from `apps/web`, pipe the output directly to Wrangler after configuring the target environment.
Use a high-entropy password supplied through a local shell variable.

```sh
node scripts/setup-release-approvals.mjs "$release_approval_password" --secrets-only |
  pnpm exec wrangler secret bulk --env production
```

The verifier uses PBKDF2-SHA-256 with a random 128-bit salt and 100,000 iterations, the Workers
Web Crypto limit. The session cookie lasts 30 minutes. A deployment shares ten login attempts
per five-minute window across operators.

The bundled 2.2.1 approval stays in the feed during rollout. After revocation, a tenant pinned
to the revoked version can recover by switching its pin or by reapproving the same verified
descriptor. Allow time for the subscriber to refresh. If a published descriptor changes, publish
a new exact version and test both presets again. Existing approvals bind to the original descriptor
and bytes.

### Local performance measurements

Use a separate production output directory and port to leave the development server alone:

```sh
NEXT_DIST_DIR=.next-perf-local pnpm --filter web build
NEXT_DIST_DIR=.next-perf-local pnpm --filter web exec next start --port 3100
# In another terminal, with the production server running:
node scripts/measure-editor-startup.mjs http://localhost:3100 test-results/startup.json
PERF_NETWORK=slow4g node scripts/measure-editor-startup.mjs http://localhost:3100 test-results/startup-slow4g.json
```

The collector creates an isolated browser context and a local blank manifest. It measures the
homepage, the transition into the editor, and a direct editor reload, recording uncompressed
script sizes, navigation timings and long tasks. External analytics and example thumbnails are
excluded; browser caching is disabled. `slow4g` uses 150 ms latency and 1.6 Mbps downstream.

Rich-text editors, video playback and the IIIF browser use shared React lazy boundaries, so npm
and embedded applications benefit without Next-specific imports. The CDN facade retains one
integrity-checked classic script and defers initialization of these components within that
script; it does not introduce additional unchecked chunk requests. Web-only dialogs, tutorials
and shell utilities load when needed. Creating a project starts its editor download in parallel
with persistence and navigation, rather than waiting for the shell to generate an identifier.

First, run the development server:

```bash
yarn dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

To create [API routes](https://nextjs.org/docs/app/building-your-application/routing/router-handlers) add an `api/` directory to the `app/` directory with a `route.ts` file. For individual endpoints, create a subfolder in the `api` directory, like `api/hello/route.ts` would map to [http://localhost:3000/api/hello](http://localhost:3000/api/hello).

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn/foundations/about-nextjs) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_source=github.com&utm_medium=referral&utm_campaign=turborepo-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
