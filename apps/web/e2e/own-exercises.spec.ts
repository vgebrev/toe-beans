// A household's own exercises (backlog P1-J, architecture D49, requirements 1.3; ui.md J4, §4.6):
// added from the picker with just a name, then logged, planned and named like the library's;
// kept to the household; archived rather than deleted once used. Each test brings its own
// household.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { blockMockFonts, dayFromToday, jsonHeaders, ownHousehold } from './mock-sign-in.js';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => blockMockFonts(page));

async function secondPerson(browser: Browser, baseURL: string): Promise<Page> {
	const context = await browser.newContext({ baseURL, storageState: undefined });
	const page = await context.newPage();
	await blockMockFonts(page);
	return page;
}

test('adding one from the picker when a search finds nothing, then logging it', async ({
	page,
	baseURL
}) => {
	await ownHousehold(page, baseURL!);
	await page.goto('/');
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page
		.getByRole('dialog', { name: 'Add' })
		.getByRole('button', { name: /Log training/ })
		.click();
	const picker = page.getByRole('dialog', { name: 'Choose an exercise' });
	await picker.getByLabel('Search exercises').fill('stop at the kerb');
	await expect(picker.getByText('No exercises match.')).toBeVisible();
	await picker.getByRole('button', { name: 'Add “stop at the kerb” as your own exercise' }).click();

	const add = page.getByRole('dialog', { name: 'Add your own exercise' });
	await expect(add.getByLabel('Name')).toHaveValue('stop at the kerb');
	await add.getByLabel('Name').fill('Stop at the kerb');
	await add.getByRole('button', { name: 'Add exercise' }).click();

	// Saving it chooses it: straight on to the quick log.
	const log = page.getByRole('dialog', { name: 'Log practice' });
	await expect(log.getByText('Stop at the kerb')).toBeVisible();
	await log.getByRole('button', { name: 'Save' }).click();
	await expect(log).toBeHidden();
	await expect(page.getByRole('status')).toContainText('Logged Stop at the kerb for Rosie.');

	// Next time the picker offers it first, under Your household's.
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page
		.getByRole('dialog', { name: 'Add' })
		.getByRole('button', { name: /Log training/ })
		.click();
	await expect(picker.getByRole('heading', { name: "Your household's" })).toBeVisible();
	await expect(picker.getByRole('button', { name: /Stop at the kerb/ })).toBeVisible();

	// A name the library already has is refused, pointing at the existing one.
	await picker.getByRole('button', { name: 'Add your own exercise' }).click();
	await add.getByLabel('Name').fill('recall basics');
	await add.getByRole('button', { name: 'Add exercise' }).click();
	await expect(
		add.getByText('The library already has an exercise called “Recall basics”.')
	).toBeVisible();
	await add.getByRole('button', { name: 'Choose “Recall basics” instead' }).click();
	await expect(log.getByText('Recall basics')).toBeVisible();
});

test('its page: marked as the household’s, edited, then archived once planned and brought back', async ({
	page,
	baseURL
}) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	const created = await page.request.post('/api/v1/exercises', {
		headers: jsonHeaders(baseURL!),
		data: JSON.stringify({ title: 'Find it' })
	});
	expect(created.status()).toBe(201);
	const own = (await created.json()) as { id: string };

	await page.goto('/library');
	await expect(page.getByRole('heading', { level: 2, name: "Your household's" })).toBeVisible();
	await page.getByRole('link', { name: /Find it/ }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Find it');
	await expect(page.getByText("Your household's exercise")).toBeVisible();
	await expect(
		page.getByText('Added by your household, not from the reviewed library.')
	).toBeVisible();

	await page.getByRole('button', { name: 'Edit' }).click();
	const edit = page.getByRole('dialog', { name: 'Edit exercise' });
	await edit.getByLabel(/Skill area/).selectOption({ label: 'Settling' });
	// How you do it: line breaks as typed, and the toolbar's light Markdown.
	const notes = edit.getByLabel(/How you do it/);
	await notes.fill('Hide a treat\nunder a cup.\n\nLift it');
	await notes.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(27, 34));
	await edit.getByRole('button', { name: 'Bold' }).click();
	await edit.getByRole('button', { name: 'Bulleted list' }).click();
	await page.keyboard.press('Enter');
	await page.keyboard.type('Say yes');
	await expect(notes).toHaveValue('Hide a treat\nunder a cup.\n\n- **Lift it**\n- Say yes');
	await edit.getByRole('button', { name: 'Preview' }).click();
	await expect(edit.getByRole('region', { name: 'Preview' }).getByRole('listitem')).toHaveCount(2);
	await edit.getByRole('button', { name: 'Edit' }).click();
	await edit.getByRole('button', { name: 'Save exercise' }).click();
	await expect(edit).toBeHidden();
	await expect(page.getByText('Saved “Find it”.')).toBeVisible();
	const how = page.getByRole('region', { name: 'How you do it' });
	await expect(how.locator('p').first()).toBeVisible();
	expect(await how.locator('p').first().innerText()).toBe('Hide a treat\nunder a cup.');
	await expect(how.locator('p br')).toHaveCount(1);
	await expect(how.getByRole('listitem')).toHaveText(['Lift it', 'Say yes']);
	await expect(how.locator('li strong')).toHaveText('Lift it');

	// Raw HTML shows as the text it is.
	await page.getByRole('button', { name: 'Edit' }).click();
	await notes.fill('<img src=x onerror="document.title=1"> treat');
	await edit.getByRole('button', { name: 'Save exercise' }).click();
	await expect(how).toContainText('<img src=x onerror="document.title=1"> treat');
	await expect(how.locator('img')).toHaveCount(0);

	// Nothing refers to it yet, so it could be deleted; once planned it can only be archived.
	await expect(page.getByRole('button', { name: 'Delete this exercise' })).toBeVisible();
	const scheduled = await page.request.post('/api/v1/planned-sessions', {
		headers: jsonHeaders(baseURL!),
		data: JSON.stringify({
			dogId: rosie!.id,
			exerciseId: own.id,
			date: dayFromToday(1),
			times: ['08:00']
		})
	});
	expect(scheduled.status()).toBe(201);
	const session = (await scheduled.json()) as { id: string };
	await page.reload();
	await page.getByRole('button', { name: 'Archive…' }).click();
	const archive = page.getByRole('dialog', { name: 'Archive “Find it”?' });
	await expect(archive.getByText(/1 planned session is cancelled/)).toBeVisible();
	await archive.getByRole('button', { name: 'Archive “Find it”' }).click();
	await expect(archive).toBeHidden();
	await expect(page.getByText(/This exercise is archived/)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Log practice' })).toBeHidden();

	// The session still names it, cancelled.
	await page.goto(`/sessions/${session.id}`);
	await expect(page.getByRole('heading', { level: 1 })).toContainText('Find it');
	await expect(page.getByText('Cancelled · not counted as done')).toBeVisible();
	// It can't go back in the plan while the exercise is archived.
	await page.getByRole('button', { name: 'Put it back in the plan' }).click();
	await expect(page.getByText(/This exercise is archived. Bring it back/)).toBeVisible();

	// The library folds it away under Archived.
	await page.goto('/library');
	await expect(page.getByText('Archived (1)')).toBeVisible();

	await page.goto(`/library/${own.id}`);
	await page.getByRole('button', { name: 'Bring it back' }).click();
	await expect(page.getByText('Brought back “Find it”.')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Log practice' })).toBeVisible();
});

test('scenario 9: another household can’t see or change one by its ID', async ({
	page,
	browser,
	baseURL
}) => {
	await ownHousehold(page, baseURL!);
	const created = await page.request.post('/api/v1/exercises', {
		headers: jsonHeaders(baseURL!),
		data: JSON.stringify({ title: 'Our secret game' })
	});
	const own = (await created.json()) as { id: string; etag: string };

	const outsider = await secondPerson(browser, baseURL!);
	await ownHousehold(outsider, baseURL!, { name: 'The Others' });
	expect((await outsider.request.get(`/api/v1/exercises/${own.id}`)).status()).toBe(404);
	const listed = (await (await outsider.request.get('/api/v1/exercises')).json()) as {
		own: unknown[];
	};
	expect(listed.own).toEqual([]);
	const changed = await outsider.request.patch(`/api/v1/exercises/${own.id}`, {
		headers: { ...jsonHeaders(baseURL!), 'if-match': own.etag },
		data: JSON.stringify({ title: 'Mine now' })
	});
	expect(changed.status()).toBe(404);
	const removed = await outsider.request.delete(`/api/v1/exercises/${own.id}`, {
		headers: { ...jsonHeaders(baseURL!), 'if-match': own.etag }
	});
	expect(removed.status()).toBe(404);
	await outsider.goto(`/library/${own.id}`);
	await expect(outsider.getByRole('heading', { level: 1 })).not.toHaveText('Our secret game');
	await outsider.context().close();

	// Still the household's own, unchanged.
	expect((await page.request.get(`/api/v1/exercises/${own.id}`)).status()).toBe(200);
});
