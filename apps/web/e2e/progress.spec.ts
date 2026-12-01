// The progress summary (FR-14, scenario 9; ui.md §4.5, architecture D53): a dog's last 7 days on
// its profile, practice apart from outcomes and Not assessed its own count, and each log's note on
// its goal's page. Each test brings its own household.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { blockMockFonts, jsonHeaders, ownHousehold } from './mock-sign-in.js';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => blockMockFonts(page));

const post = async (page: Page, baseURL: string, path: string, data: object) => {
	const response = await page.request.post(path, {
		headers: jsonHeaders(baseURL),
		data: JSON.stringify(data)
	});
	expect(response.status()).toBe(201);
	return (await response.json()) as { id: string };
};

test("a dog's last 7 days on its profile, and its notes beside the goal", async ({
	page,
	baseURL
}) => {
	const [rosie, miso] = await ownHousehold(page, baseURL!, { dogs: ['Rosie', 'Miso'] });
	await page.goto(`/dogs/${rosie!.id}`);
	const week = page.getByRole('region', { name: 'Last 7 days' });
	await expect(week).toContainText('Nothing logged in the last 7 days.');
	await expect(week.getByRole('link')).toHaveCount(0);

	const log = (dogId: string, body: object = {}) =>
		post(page, baseURL!, '/api/v1/session-logs', { dogId, exerciseId: 'recall-basics', ...body });
	await log(rosie!.id, { outcome: 'successful', notes: 'Came from the gate' });
	await log(rosie!.id);
	await log(rosie!.id);
	await log(miso!.id, { outcome: 'not_yet' });
	await post(page, baseURL!, '/api/v1/behaviour-events', {
		dogId: rosie!.id,
		category: 'toileting_accident'
	});

	await page.reload();
	const lines = week.getByRole('list', { name: "Rosie's last 7 days" }).getByRole('listitem');
	await expect(lines).toHaveText([
		'Practised on 1 of the last 7 days · 3 sessions',
		/^How it went:\s*1 successful\s*2 not assessed$/,
		'Events: 1 accident'
	]);
	// Not assessed is its own count, never folded into success, and Miso's log isn't Rosie's.
	await expect(week).not.toContainText('not yet');
	await expect(week).not.toContainText('%');

	await week.getByRole('link', { name: 'See these days in History' }).click();
	await expect(page).toHaveURL(/\/history\?from=\d{4}-\d{2}-\d{2}$/);
	await expect(page.getByRole('button', { name: 'Show dog: Rosie' })).toBeVisible();

	const goal = await post(page, baseURL!, `/api/v1/dogs/${rosie!.id}/goals`, {
		exerciseId: 'recall-basics'
	});
	await page.goto(`/goals/${goal.id}`);
	const practice = page.getByRole('list', { name: 'Recent practice' });
	await expect(practice.getByRole('listitem')).toHaveCount(3);
	await expect(practice).toContainText('Came from the gate');
});

test('scenario 9: an outsider reaches no dog’s last 7 days by ID', async ({
	page,
	browser,
	baseURL
}) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	expect((await page.request.get(`/api/v1/dogs/${rosie!.id}/last-7-days`)).status()).toBe(200);

	const outsider = await secondPerson(browser, baseURL!);
	await ownHousehold(outsider, baseURL!, { dogs: [], name: 'The Others' });
	expect((await outsider.request.get(`/api/v1/dogs/${rosie!.id}/last-7-days`)).status()).toBe(404);
	await outsider.context().close();
});

async function secondPerson(browser: Browser, baseURL: string): Promise<Page> {
	const context = await browser.newContext({ baseURL, storageState: undefined });
	const page = await context.newPage();
	await blockMockFonts(page);
	return page;
}
