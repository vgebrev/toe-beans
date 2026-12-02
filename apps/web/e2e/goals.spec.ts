// Training goals (FR-11, FR-14, NFR-13, scenario 9; ui.md §4.5, §4.6, architecture D52): set from
// the dog profile or an exercise's page, moved on through stages and contexts with the history
// kept, ended and reopened, deleted without touching logs. Each test brings its own household.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { blockMockFonts, jsonHeaders, ownHousehold } from './mock-sign-in.js';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => blockMockFonts(page));

const post = async (page: Page, baseURL: string, path: string, data: object) => {
	const response = await page.request.post(path, {
		headers: jsonHeaders(baseURL),
		data: JSON.stringify(data)
	});
	return {
		status: response.status(),
		body: (await response.json()) as { id: string; etag: string }
	};
};

test('a goal set from the profile, moved on to somewhere new, its history kept', async ({
	page,
	baseURL
}) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	await page.goto(`/dogs/${rosie!.id}`);
	const goals = page.getByRole('region', { name: 'Training goals' });
	await expect(goals).toContainText('Pick a skill to work on');

	await goals.getByRole('button', { name: 'Set a goal' }).click();
	await page
		.getByRole('dialog', { name: 'Choose a skill to work on' })
		.getByRole('button', { name: /^Recall basics/ })
		.click();
	const set = page.getByRole('dialog', { name: 'Set a goal for Rosie' });
	await set.getByText('Developing').click();
	await set.getByLabel(/Where/).fill('in the kitchen');
	await set.getByRole('button', { name: 'Set goal' }).click();
	await expect(set).toBeHidden();
	await expect(page.getByText('Set a goal for Recall basics.')).toBeVisible();
	const card = goals.getByRole('link', { name: /Recall basics/ });
	await expect(card).toContainText('Developing');
	await expect(card).toContainText('in the kitchen');
	await expect(card).toContainText('not practised yet');

	// The picker marks it, and choosing it again opens the goal rather than a second one.
	await goals.getByRole('button', { name: 'Set a goal' }).click();
	const picker = page.getByRole('dialog', { name: 'Choose a skill to work on' });
	await expect(picker.getByRole('button', { name: /^Recall basics/ })).toContainText(
		'Goal: Developing'
	);
	await picker.getByRole('button', { name: /^Recall basics/ }).click();
	await expect(
		page.getByRole('heading', { level: 1, name: 'Rosie · Recall basics' })
	).toBeVisible();

	// Reliable in the kitchen, then on to the garden.
	await page.getByRole('button', { name: 'Update' }).click();
	let update = page.getByRole('dialog', { name: 'Rosie · Recall basics' });
	await update.getByText("You're ready to move on when").click();
	await expect(update).toContainText('nearly every time you call');
	await update.getByText('Reliable', { exact: true }).click();
	await update.getByRole('button', { name: 'Save' }).click();
	await expect(update).toBeHidden();
	await expect(page.getByText('Saved: Reliable, in the kitchen.')).toBeVisible();

	await page.getByRole('button', { name: 'Update' }).click();
	update = page.getByRole('dialog', { name: 'Rosie · Recall basics' });
	await update.getByRole('button', { name: 'Move on to somewhere new' }).click();
	await expect(update.getByLabel(/Where/)).toBeFocused();
	await expect(update.getByLabel(/Where/)).toHaveValue('');
	await update.getByLabel(/Where/).fill('in the garden');
	await update.getByRole('button', { name: 'Save' }).click();
	await expect(update).toBeHidden();

	const history = page.getByRole('region', { name: 'History' });
	await expect(history.getByRole('listitem')).toHaveText([
		/^Moved on: Developing · in the garden/,
		/^Reliable · in the kitchen/,
		/^Set at Developing · in the kitchen/
	]);
	await expect(page.getByRole('list', { name: 'How far along' })).toContainText('Developing');

	// An unchanged save writes nothing.
	await page.getByRole('button', { name: 'Update' }).click();
	update = page.getByRole('dialog', { name: 'Rosie · Recall basics' });
	await update.getByRole('button', { name: 'Save' }).click();
	await expect(update.getByText("Nothing's changed, so there's nothing to save.")).toBeVisible();
});

test("progress on an exercise's page, practice as a guide, ending, reopening and deleting", async ({
	page,
	baseURL
}) => {
	const [rosie, bean] = await ownHousehold(page, baseURL!, { dogs: ['Rosie', 'Bean'] });
	const logged = await post(page, baseURL!, '/api/v1/session-logs', {
		dogId: bean!.id,
		exerciseId: 'recall-basics'
	});
	expect(logged.status).toBe(201);
	expect(
		(await post(page, baseURL!, `/api/v1/dogs/${rosie!.id}/goals`, { exerciseId: 'recall-basics' }))
			.status
	).toBe(201);

	await page.goto('/library/recall-basics');
	const progress = page.getByRole('region', { name: 'Progress' });
	await expect(progress.getByRole('link', { name: /Rosie/ })).toContainText('Introduced');
	await progress.getByRole('button', { name: 'Set a goal for Bean' }).click();
	const set = page.getByRole('dialog', { name: 'Set a goal for Bean' });
	await set.getByText('Reliable', { exact: true }).click();
	await set.getByRole('button', { name: 'Set goal' }).click();
	await expect(set).toBeHidden();
	await expect(page.getByText('Set a goal for Recall basics.')).toBeVisible();

	// Bean's logged practice shows as it was logged: Not assessed is no success.
	await progress.getByRole('link', { name: /Bean/ }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Bean · Recall basics' })).toBeVisible();
	const practice = page.getByRole('region', { name: 'Recent practice' });
	await expect(practice.getByRole('listitem')).toHaveCount(1);
	await expect(practice).toContainText('Not assessed');
	await expect(practice).toContainText('Last practised today');

	// Achieved, then back to work on.
	await page.getByRole('button', { name: 'More for this goal' }).click();
	await page.getByRole('button', { name: 'Achieved' }).click();
	await expect(page.getByText('Achieved: Recall basics. Well done, Bean!')).toBeVisible();
	await expect(page.getByText(/Achieved, \w/)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Update' })).toBeHidden();
	await page.getByRole('button', { name: 'Work on it again' }).click();
	await expect(page.getByRole('button', { name: 'Update' })).toBeVisible();
	await expect(page.getByRole('region', { name: 'History' }).getByRole('listitem')).toHaveText([
		/^Back to work on/,
		/^Achieved/,
		/^Set at Reliable/
	]);

	// Deleting it, confirmed; the log stays.
	await page.getByRole('button', { name: 'More for this goal' }).click();
	await page.getByRole('button', { name: 'Delete this goal' }).click();
	await expect(
		page.getByText('Its history goes too. Logged practice stays in History.')
	).toBeVisible();
	await page.getByRole('button', { name: 'Delete goal' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Bean' })).toBeVisible();
	await expect(page.getByRole('region', { name: 'Training goals' })).toContainText(
		'Pick a skill to work on'
	);
	expect((await page.request.get(`/api/v1/session-logs/${logged.body.id}`)).status()).toBe(200);
});

test('a change made elsewhere is never overwritten without asking', async ({ page, baseURL }) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	const goal = await post(page, baseURL!, `/api/v1/dogs/${rosie!.id}/goals`, {
		exerciseId: 'recall-basics'
	});
	await page.goto(`/goals/${goal.body.id}`);
	await page.getByRole('button', { name: 'Update' }).click();
	const update = page.getByRole('dialog', { name: 'Rosie · Recall basics' });
	await update.getByText('Developing').click();

	const elsewhere = await page.request.patch(`/api/v1/goals/${goal.body.id}`, {
		headers: { ...jsonHeaders(baseURL!), 'if-match': goal.body.etag },
		data: JSON.stringify({ context: 'in the garden' })
	});
	expect(elsewhere.status()).toBe(200);

	await update.getByRole('button', { name: 'Save' }).click();
	await expect(update.getByText(/changed this a moment ago/)).toBeVisible();
	await update.getByRole('button', { name: 'See their version' }).click();
	await expect(update.getByLabel(/Where/)).toHaveValue('in the garden');
});

async function secondPerson(browser: Browser, baseURL: string): Promise<Page> {
	const context = await browser.newContext({ baseURL, storageState: undefined });
	const page = await context.newPage();
	await blockMockFonts(page);
	return page;
}

test('scenario 9: an outsider reaches no goal by ID', async ({ page, browser, baseURL }) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	const goal = await post(page, baseURL!, `/api/v1/dogs/${rosie!.id}/goals`, {
		exerciseId: 'recall-basics'
	});
	expect(
		(await post(page, baseURL!, `/api/v1/dogs/${rosie!.id}/goals`, { exerciseId: 'recall-basics' }))
			.status
	).toBe(409);

	const outsider = await secondPerson(browser, baseURL!);
	await ownHousehold(outsider, baseURL!, { dogs: [], name: 'The Others' });
	expect((await outsider.request.get(`/api/v1/goals/${goal.body.id}`)).status()).toBe(404);
	expect((await outsider.request.get(`/api/v1/dogs/${rosie!.id}/goals`)).status()).toBe(404);
	const listed = await outsider.request.get('/api/v1/goals?exercise=recall-basics');
	expect(await listed.json()).toEqual({ goals: [] });
	expect(
		(
			await outsider.request.patch(`/api/v1/goals/${goal.body.id}`, {
				headers: { ...jsonHeaders(baseURL!), 'if-match': goal.body.etag },
				data: JSON.stringify({ stage: 'reliable' })
			})
		).status()
	).toBe(404);
	expect(
		(
			await outsider.request.delete(`/api/v1/goals/${goal.body.id}`, {
				headers: { ...jsonHeaders(baseURL!), 'if-match': goal.body.etag }
			})
		).status()
	).toBe(404);
	expect(
		(await post(outsider, baseURL!, `/api/v1/dogs/${rosie!.id}/goals`, { exerciseId: 'name-game' }))
			.status
	).toBe(404);
	expect((await outsider.goto(`/goals/${goal.body.id}`))?.status()).toBe(404);
	await outsider.context().close();
});
