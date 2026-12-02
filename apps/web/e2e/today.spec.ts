// Today (FR-06, scenario 3; ui.md §4.1): overdue, planned, done and skipped for the household,
// each dog named, with the quick log one tap from a card. Each test brings its own household, in
// Johannesburg. Times are on the real clock: 00:00 today has passed and 23:55 hasn't, unless the
// suite runs in the five minutes either side of midnight there.
import { expect, test, type Page } from '@playwright/test';
import { blockMockFonts, dayFromToday, jsonHeaders, ownHousehold } from './mock-sign-in.js';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => blockMockFonts(page));

async function schedule(
	page: Page,
	baseURL: string,
	body: { dogId: string; exerciseId: string; time: string }
) {
	const { time, ...rest } = body;
	const response = await page.request.post('/api/v1/planned-sessions', {
		headers: jsonHeaders(baseURL),
		data: JSON.stringify({ date: dayFromToday(0), times: [time], ...rest })
	});
	expect(response.status()).toBe(201);
	return (await response.json()) as { id: string; etag: string };
}

test('FR-06: overdue, planned, done and skipped, each dog named, logged from its card', async ({
	page,
	baseURL
}) => {
	const [rosie, miso] = await ownHousehold(page, baseURL!, { dogs: ['Rosie', 'Miso'] });
	await schedule(page, baseURL!, { dogId: rosie!.id, exerciseId: 'recall-basics', time: '00:00' });
	await schedule(page, baseURL!, { dogId: miso!.id, exerciseId: 'recall-basics', time: '23:55' });
	const skipped = await schedule(page, baseURL!, {
		dogId: rosie!.id,
		exerciseId: 'name-game',
		time: '23:55'
	});
	await page.request.patch(`/api/v1/planned-sessions/${skipped.id}`, {
		headers: { ...jsonHeaders(baseURL!), 'if-match': skipped.etag },
		data: JSON.stringify({ status: 'skipped' })
	});
	const adHoc = await page.request.post('/api/v1/session-logs', {
		headers: jsonHeaders(baseURL!),
		data: JSON.stringify({ dogId: miso!.id, exerciseId: 'name-game', outcome: 'successful' })
	});
	expect(adHoc.status()).toBe(201);

	await page.goto('/');
	const overdue = page.getByRole('region', { name: 'Overdue (1)' });
	const planned = page.getByRole('region', { name: 'Planned' });
	const done = page.getByRole('region', { name: 'Done' });
	await expect(overdue.getByRole('link', { name: /Recall basics/ })).toContainText('Rosie');
	await expect(planned.getByRole('link', { name: /Recall basics/ })).toContainText('Miso');
	const practised = done.getByRole('link', { name: /name game/i });
	await expect(practised).toContainText('Miso');
	await expect(practised).toContainText('Successful');
	await expect(practised).toContainText('by Test owner');
	// Skipped is collapsed, and never among the done.
	const skippedGroup = page.getByText('Skipped (1)');
	await expect(skippedGroup).toBeVisible();
	await expect(page.getByRole('link', { name: /name game.*Rosie/i })).toBeHidden();
	await skippedGroup.click();
	await expect(page.getByRole('link', { name: /name game.*Rosie/i })).toContainText('Skipped');

	// The quick log straight from the overdue card: Rosie's, not Miso's (J3).
	const started = Date.now();
	await overdue.getByRole('button', { name: 'Log Recall basics for Rosie' }).click();
	const sheet = page.getByRole('dialog', { name: 'Log practice' });
	await expect(sheet.getByText('Rosie')).toBeVisible();
	await expect(sheet.getByRole('radio', { name: 'Not assessed' })).toBeChecked();
	await sheet.getByRole('radio', { name: 'Partially successful' }).check({ force: true });
	await sheet.getByRole('button', { name: 'Save' }).click();
	await expect(sheet).toBeHidden();
	await expect(page.getByText('Logged. Recall basics is done.')).toBeVisible();
	const seconds = (Date.now() - started) / 1000;
	test.info().annotations.push({ type: 'quick log from Today', description: `${seconds} s` });
	expect(seconds).toBeLessThan(30);
	await expect(page.getByRole('region', { name: /Overdue/ })).toBeHidden();
	const logged = done.getByRole('link', { name: /Recall basics/ });
	await expect(logged).toContainText('Rosie');
	await expect(logged).toContainText('Partially successful');

	// The switcher keeps each dog's day apart.
	await page.getByRole('button', { name: /^Show dog:/ }).click();
	await page
		.getByRole('dialog', { name: 'Show dog' })
		.getByRole('button', { name: 'Miso' })
		.click();
	await expect(done.getByRole('link')).toHaveCount(1);
	await expect(done.getByRole('link', { name: /name game/i })).toBeVisible();
	await expect(planned.getByRole('link', { name: /Recall basics/ })).toContainText('Miso');
	await expect(page.getByText('Skipped (1)')).toBeHidden();

	// A planned card opens its session.
	await planned.getByRole('link', { name: /Recall basics/ }).click();
	await expect(page).toHaveURL(/\/sessions\//);
	await expect(page.getByRole('button', { name: 'Log practice' })).toBeVisible();
});

test.describe('P1-I: a list kept in the other order', () => {
	// The service worker would fetch the app's code itself, past the blocking route below.
	test.use({ serviceWorkers: 'block' });

	test('shows that way from the first paint, before the app’s code runs, with one fetch', async ({
		page,
		baseURL
	}) => {
		const [rosie] = await ownHousehold(page, baseURL!);
		for (const [exerciseId, minutes] of [
			['recall-basics', 2],
			['name-game', 1]
		] as const) {
			const logged = await page.request.post('/api/v1/session-logs', {
				headers: jsonHeaders(baseURL!),
				data: JSON.stringify({
					dogId: rosie!.id,
					exerciseId,
					practisedAt: new Date(Date.now() - minutes * 60_000).toISOString()
				})
			});
			expect(logged.status()).toBe(201);
		}
		await page.goto('/');
		const done = page.getByRole('region', { name: 'Done' });
		const cards = done.getByRole('listitem');
		await expect(cards.nth(0)).toContainText('The name game');
		await page.getByRole('button', { name: 'Show oldest first: Done' }).click();
		await expect(cards.nth(0)).toContainText('Recall basics');

		// Without the app's code, only the server's page (in the rule's order) and the inline script.
		await page.route('**/_app/immutable/**/*.js', (route) => route.abort());
		await page.reload();
		await expect(page.locator('html')).not.toHaveAttribute('data-orders-live');
		const top = async (name: RegExp) => (await done.getByRole('link', { name }).boundingBox())!.y;
		expect(await top(/Recall basics/)).toBeLessThan(await top(/name game/i));
		const button = done.locator('[data-sort="today-done"]');
		await expect(button.locator('[data-sort-icon="flip"]')).toBeVisible();
		await expect(button.locator('[data-sort-icon="now"]')).toBeHidden();

		// With it, the page takes over in the same order, having asked for the day once.
		await page.unroute('**/_app/immutable/**/*.js');
		let fetches = 0;
		page.on('request', (request) => {
			if (new URL(request.url()).pathname.endsWith('/__data.json')) fetches++;
		});
		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-orders-live', '');
		await expect(cards.nth(0)).toContainText('Recall basics');
		await expect(button).toHaveAttribute('aria-label', 'Show newest first: Done');
		await expect(button.locator('[data-sort-icon="now"]')).toBeVisible();
		await expect(button.locator('[data-sort-icon="flip"]')).toBeHidden();
		expect(fetches).toBe(0);
	});
});

test('an empty day suggests scheduling from the library', async ({ page, baseURL }) => {
	await ownHousehold(page, baseURL!, { dogs: ['Rosie'] });
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Nothing planned today' })).toBeVisible();
	await page.getByRole('link', { name: 'Schedule' }).click();
	await expect(page).toHaveURL(new RegExp(`/plan/new\\?date=${dayFromToday(0)}`));
});

test('a failed load says so rather than showing an empty day (NFR-04)', async ({
	page,
	baseURL
}) => {
	await ownHousehold(page, baseURL!, { dogs: ['Rosie'] });
	await page.route('**/api/v1/today', (route) => route.abort('internetdisconnected'));
	await page.goto('/plan');
	await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Today' }).click();
	await expect(
		page.getByText("Couldn't load today — check your connection, then reload.")
	).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Nothing planned today' })).toBeHidden();
});
