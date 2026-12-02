// The starter plan (FR-13, scenario 9; ui.md §4.5, architecture D54): ideas on a dog's profile for
// its age, a goal set from one, one dismissed and brought back, and a care prompt opening Add care
// task with no date. Each test brings its own household. The e2e server isn't prod, so unreviewed
// tags and prompts are offered too, marked as drafts.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { addDog, blockMockFonts, dayFromToday, ownHousehold } from './mock-sign-in.js';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => blockMockFonts(page));

test('ideas for a young puppy: set a goal, dismiss one, add a care prompt', async ({
	page,
	baseURL
}) => {
	await ownHousehold(page, baseURL!, { dogs: [] });
	const rosie = await addDog(page, baseURL!, {
		name: 'Rosie',
		birth: { date: dayFromToday(-70), precision: 'day' }
	});
	await page.goto(`/dogs/${rosie.id}`);
	const ideas = page.getByRole('region', { name: 'Ideas to start with' });
	await expect(ideas).toContainText('If your puppy school or trainer has a plan, follow theirs.');

	// Ten weeks old: the best-started-young come first, three at a time, the rest folded.
	const exercises = ideas.getByRole('list', { name: 'Exercises to try' }).getByRole('listitem');
	await expect(exercises.first()).toContainText('Best started young');
	await expect(ideas.getByRole('listitem').filter({ hasText: 'Stop-go on walks' })).toHaveCount(0);
	await expect(ideas.locator('summary', { hasText: /More ideas \(\d+\)/ })).toBeVisible();

	// A goal set from an idea takes it off the list.
	const first = (await exercises.first().getByRole('link').textContent())!.trim();
	await exercises.first().getByRole('button', { name: 'Set a goal' }).click();
	const sheet = page.getByRole('dialog', { name: 'Set a goal for Rosie' });
	await sheet.getByRole('button', { name: 'Set goal' }).click();
	await expect(sheet).toBeHidden();
	await expect(page.getByRole('list', { name: 'Goals being worked on' })).toContainText(first);
	await expect(ideas.getByRole('link', { name: first })).toHaveCount(0);

	// Dismissed, then suggested again.
	const second = (await exercises.first().getByRole('link').textContent())!.trim();
	await ideas.getByRole('button', { name: `Dismiss ${second}` }).click();
	await expect(page.getByRole('status')).toContainText(`Dismissed ${second}.`);
	await expect(ideas.getByRole('link', { name: second })).toHaveCount(0);
	await ideas.locator('summary', { hasText: 'Dismissed (1)' }).click();
	await ideas.getByRole('button', { name: `Suggest ${second} again` }).click();
	await expect(ideas.getByRole('link', { name: second })).toBeVisible();
	await expect(ideas.locator('summary', { hasText: 'Dismissed' })).toHaveCount(0);

	// Care prompts are on the Care tab. One opens Add care task for Rosie, with its kind and title
	// but no date.
	await expect(page.getByRole('region', { name: 'To ask your vet about' })).toBeHidden();
	await page.getByRole('tab', { name: 'Care' }).click();
	const vet = page
		.getByRole('region', { name: 'To ask your vet about' })
		.getByRole('list', { name: 'To ask your vet about' });
	await vet
		.getByRole('listitem')
		.filter({ hasText: 'A puppy class' })
		.getByRole('link', { name: 'Add to care' })
		.click();
	await expect(page.getByRole('heading', { name: 'Add care task' })).toBeVisible();
	await expect(page.getByRole('group', { name: 'Dog' })).toContainText('Rosie');
	await expect(page.getByRole('radio', { name: 'Puppy school' })).toBeChecked();
	await expect(page.getByLabel('Title')).toHaveValue('A puppy class');
	await expect(page.getByLabel('Date')).toHaveValue('');
	await page.getByLabel('Date').fill(dayFromToday(5));
	await page.getByRole('button', { name: 'Add care task' }).click();
	await expect(page).toHaveURL(/\/care$/);

	// Planned, so no longer suggested.
	await page.goto(`/dogs/${rosie.id}?tab=care`);
	await expect(vet.getByRole('listitem').filter({ hasText: 'A puppy class' })).toHaveCount(0);
	await expect(vet.getByRole('listitem').filter({ hasText: 'Puppy vaccinations' })).toBeVisible();
});

test('without a birth date, nothing is held back by age and it asks for one', async ({
	page,
	baseURL
}) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	await page.goto(`/dogs/${rosie!.id}`);
	const ideas = page.getByRole('region', { name: 'Ideas to start with' });
	await expect(ideas.getByRole('link', { name: "Add Rosie's birth date" })).toBeVisible();
	await expect(ideas).not.toContainText('Best started young');
	await page.getByRole('tab', { name: 'Care' }).click();
	const vet = page.getByRole('region', { name: 'To ask your vet about' });
	await expect(vet.getByRole('listitem').filter({ hasText: 'Puppy vaccinations' })).toHaveCount(0);
	await expect(
		vet.getByRole('listitem').filter({ hasText: 'Worms, ticks and fleas' })
	).toBeVisible();
});

test('scenario 9: an outsider reaches no dog’s starter plan by ID', async ({
	page,
	browser,
	baseURL
}) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	const plan = `/api/v1/dogs/${rosie!.id}/starter-plan`;
	const dismissed = `${plan}/dismissed/exercise:name-game`;
	expect((await page.request.get(plan)).status()).toBe(200);

	const outsider = await secondPerson(browser, baseURL!);
	await ownHousehold(outsider, baseURL!, { dogs: [], name: 'The Others' });
	expect((await outsider.request.get(plan)).status()).toBe(404);
	expect((await outsider.request.put(dismissed, { headers: origin(baseURL!) })).status()).toBe(404);
	await outsider.context().close();
	const after = (await (await page.request.get(plan)).json()) as { dismissed: unknown[] };
	expect(after.dismissed).toEqual([]);
});

const origin = (baseURL: string) => ({ origin: baseURL });

async function secondPerson(browser: Browser, baseURL: string): Promise<Page> {
	const context = await browser.newContext({ baseURL, storageState: undefined });
	const page = await context.newPage();
	await blockMockFonts(page);
	return page;
}
