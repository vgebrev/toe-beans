// End-to-end tests (architecture §10) on the two acceptance phones (requirements, CLAUDE.md),
// emulated in Chromium: the target is Chrome on Android. The tests run against the production
// build, so they exercise what ships, and need MongoDB like `pnpm dev` does.
import { createECDH } from 'node:crypto';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import { E2E_SENTRY_DSN } from './e2e/error-relay.js';
import { SIGNED_IN } from './e2e/mock-sign-in.js';
import { PUSH_SERVICE_ORIGIN } from './e2e/push-service.js';
import { TICK_SECRET } from './e2e/tick.js';

// MONGODB_URI and friends from the repo root's .env, as for `pnpm dev`. The shell's own
// variables win.
const rootEnv = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const port = 4173;

// Production refuses requests without the Cloudflare Worker's secret header (architecture §8.4),
// so the tests send it like the Worker does. Server renders call the API in-process without it,
// and that has to keep working (hooks.server.ts).
const PROXY_SECRET = 'e2e-proxy-secret-at-least-thirty-two-chars';

// A VAPID pair for the run. Tests read the public key from the API, so a reused server with an
// older pair still works.
const vapid = createECDH('prime256v1');
vapid.generateKeys();

// Built from Playwright's Pixel 7 profile (Chrome for Android), resized to each phone. The
// viewports are the visible area above the phone's own navigation buttons. The Samsung's is
// measured (the owner's DevTools profile matched to the real phone); the Redmi's is estimated
// until measured the same way (S13).
const android = (
	model: string,
	androidVersion: number,
	width: number,
	height: number,
	dpr: number
) => ({
	...devices['Pixel 7'],
	userAgent: devices['Pixel 7'].userAgent.replace(
		'Android 14; Pixel 7',
		`Android ${androidVersion}; ${model}`
	),
	viewport: { width, height },
	deviceScaleFactor: dpr
});

export default defineConfig({
	testDir: 'e2e',
	// The stand-in push service reminders are sent to (e2e/push-service.ts).
	globalSetup: './e2e/push-service.ts',
	// Every test makes its own people and household, so tests in one file can run side by side too.
	// It also lets CI's shards split evenly by test instead of by whole file.
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: `http://localhost:${port}`,
		extraHTTPHeaders: { 'x-toe-beans-proxy': PROXY_SECRET },
		trace: 'retain-on-failure'
	},
	projects: [
		// Signs in once through the mock provider; the phones reuse the session. The auth suite
		// starts signed out instead.
		{ name: 'sign-in', testMatch: /auth\.setup\.ts/ },
		// Measured: 384 × 700 CSS px. 1080 px wide at One UI's default display size is 2.8125×.
		{
			name: 'galaxy-s23-fe',
			use: { ...android('SM-S711B', 15, 384, 700, 2.8125), storageState: SIGNED_IN },
			dependencies: ['sign-in']
		},
		// Estimated: 1080 × 2400 at 2.75× is ~393 × 873 CSS px, minus status and navigation bars.
		{
			name: 'redmi-note-12-pro',
			use: { ...android('22101316G', 15, 393, 830, 2.75), storageState: SIGNED_IN },
			dependencies: ['sign-in']
		}
	],
	webServer: {
		command: 'pnpm build && node build',
		// Ready once Mongo is connected and migrated.
		url: `http://localhost:${port}/readyz`,
		reuseExistingServer: !process.env.CI,
		timeout: 180_000,
		env: {
			PORT: String(port),
			// Its own database, so tests never touch dev data.
			MONGODB_DB: 'toe-beans-e2e',
			LOG_LEVEL: 'warn',
			// Always the mock provider (docker compose / the CI service), whatever .env says, so
			// tests sign in by filling its form (architecture §3.4).
			PUBLIC_BASE_URL: `http://localhost:${port}`,
			OIDC_ISSUER: 'http://localhost:8090/default',
			OIDC_CLIENT_ID: 'toe-beans-e2e',
			OIDC_CLIENT_SECRET: 'e2e-secret',
			// Whatever .env says: deleting a test account must never reach a real Auth0 tenant.
			// Empty counts as unset, so the mock's users are left alone (architecture D38).
			AUTH0_DOMAIN: '',
			AUTH0_MANAGEMENT_CLIENT_ID: '',
			AUTH0_MANAGEMENT_CLIENT_SECRET: '',
			// Every test signs in from localhost, which would soon hit the per-address limit.
			AUTH_RATE_LIMIT: '10000',
			INVITE_RATE_LIMIT: '10000',
			// Tests share people across files, so the per-person limits would bite too (D32).
			WRITE_RATE_LIMIT: '10000',
			PHOTO_RATE_LIMIT: '10000',
			ERROR_REPORT_RATE_LIMIT: '10000',
			// Whatever .env says: error reports go through the relay to a host that isn't there,
			// never to a real Sentry project (e2e/error-relay.ts).
			SENTRY_DSN: E2E_SENTRY_DSN,
			// Whatever .env says: tests invite made-up addresses, and must never send real mail.
			EMAIL_SENDER: 'console',
			// Test photos in their own directory, never dev's photos or a real bucket.
			PHOTO_STORE: 'filesystem',
			PHOTO_DIR: join(tmpdir(), 'toe-beans-e2e-photos'),
			BODY_SIZE_LIMIT: '11M',
			// Reminders go to the stand-in push service, and only when a test runs the tick.
			VAPID_PUBLIC_KEY: vapid.getPublicKey().toString('base64url'),
			// Padded to 32 bytes: Node drops the private key's leading zero bytes, so about one run
			// in 256 got a 42-character key the config refuses (web-push issue #295).
			VAPID_PRIVATE_KEY: Buffer.from(vapid.getPrivateKey('hex').padStart(64, '0'), 'hex').toString(
				'base64url'
			),
			PUSH_SERVICE_ORIGINS: PUSH_SERVICE_ORIGIN,
			WORKER_MODE: 'http',
			TICK_SECRET,
			PROXY_SECRET
		}
	}
});
