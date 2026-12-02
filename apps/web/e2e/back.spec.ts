// The phone's Back closes an open sheet before it leaves the page (backlog P1-K, ui.md §5.7):
// each sheet adds a shallow history entry, a chain of sheets shares one, a sheet closed by its ×
// leaves no entry behind, and a filter or a link chosen in a sheet leaves the history as it was.
import { expect, test, type Page } from '@playwright/test';
import { blockMockFonts, ownHousehold } from './mock-sign-in.js';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => blockMockFonts(page));

/** Today, reached from More, so Back has somewhere to leave to. */
async function todayFromMore(page: Page) {
	await page.goto('/more');
	await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Today' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
}

test('Back closes the Add menu and the page stays; Back again leaves it', async ({
	page,
	baseURL
}) => {
	await ownHousehold(page, baseURL!);
	await todayFromMore(page);

	const add = page.getByRole('button', { name: 'Add', exact: true });
	await add.click();
	const menu = page.getByRole('dialog', { name: 'Add' });
	await expect(menu).toBeVisible();

	await page.goBack();
	await expect(menu).toBeHidden();
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
	await expect(add).toBeFocused();

	await page.goBack();
	await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
});

test('a sheet closed by its × leaves no step for Back', async ({ page, baseURL }) => {
	await ownHousehold(page, baseURL!);
	await todayFromMore(page);

	await page.getByRole('button', { name: 'Add', exact: true }).click();
	const menu = page.getByRole('dialog', { name: 'Add' });
	await menu.getByRole('button', { name: 'Close' }).click();
	await expect(menu).toBeHidden();

	await page.goBack();
	await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
});

test('one sheet leading to the next is one step: Back from the picker is back on the page', async ({
	page,
	baseURL
}) => {
	await ownHousehold(page, baseURL!);
	await todayFromMore(page);

	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await page
		.getByRole('dialog', { name: 'Add' })
		.getByRole('button', { name: /Log training/ })
		.click();
	const picker = page.getByRole('dialog', { name: 'Choose an exercise' });
	await expect(picker).toBeVisible();

	await page.goBack();
	await expect(picker).toBeHidden();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();

	await page.goBack();
	await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
});

test('a filter chosen in a sheet replaces the page, as before', async ({ page, baseURL }) => {
	await ownHousehold(page, baseURL!);
	await todayFromMore(page);
	await page
		.getByRole('navigation', { name: 'Main' })
		.getByRole('link', { name: 'History' })
		.click();
	await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();

	await page.getByRole('button', { name: /^Exercise:/ }).click();
	await page
		.getByRole('dialog', { name: 'Exercise' })
		.getByRole('button', { name: /^Recall basics/ })
		.click();
	await expect(page).toHaveURL(/[?&]exercise=/);
	await expect(page.getByRole('dialog')).toHaveCount(0);

	await page.goBack();
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
});

test('Back from a page opened from a sheet returns to the page with the sheet closed', async ({
	page,
	baseURL
}) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	await page.goto('/dogs');
	await page.getByRole('link', { name: /Rosie/ }).first().click();
	await expect(page).toHaveURL(`/dogs/${rosie!.id}`);

	await page.getByRole('button', { name: 'More for Rosie' }).click();
	await page.getByRole('link', { name: 'Edit details' }).click();
	await expect(page).toHaveURL(`/dogs/${rosie!.id}/edit`);

	await page.goBack();
	await expect(page).toHaveURL(`/dogs/${rosie!.id}`);
	await expect(page.getByRole('heading', { level: 1, name: 'Rosie' })).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(0);
	// The menu's old step is passed over once the page is back: the entry's state, as Kit keeps
	// it in history.state (devalue), names no sheet.
	await expect
		.poll(() => page.evaluate(() => String(history.state?.['sveltekit:metadata']?.state ?? '')))
		.not.toMatch(/"sheets":\d+\},\[\d/);

	// So one more Back leaves the profile.
	await page.goBack();
	await expect(page).toHaveURL('/dogs');
});

test('a reload with a sheet open opens the page without it', async ({ page, baseURL }) => {
	await ownHousehold(page, baseURL!);
	await todayFromMore(page);
	await page.getByRole('button', { name: 'Add', exact: true }).click();
	await expect(page.getByRole('dialog', { name: 'Add' })).toBeVisible();

	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
	await expect(page.getByRole('dialog')).toHaveCount(0);
});
