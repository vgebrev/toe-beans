// Care records and contacts (FR-15, NFR-13, scenario 9; ui.md §4.5, architecture D51): a dog's
// health info, health notes and weights on its profile, and the household's contacts. Each test
// brings its own household.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { blockMockFonts, jsonHeaders, ownHousehold } from './mock-sign-in.js';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => blockMockFonts(page));

const today = () =>
	new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Johannesburg' }).format(new Date());

test('health info, a health note and weights from the dog profile', async ({ page, baseURL }) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	await page.goto(`/dogs/${rosie!.id}?tab=care`);

	// What stays true about her health.
	await page.getByRole('button', { name: 'Add health info' }).click();
	const info = page.getByRole('dialog', { name: "Rosie's health info" });
	await info.getByLabel('Health info').fill('Allergic to chicken.\nMicrochip 900 1234');
	await info.getByRole('button', { name: 'Save health info' }).click();
	await expect(info).toBeHidden();
	await expect(page.getByText("Saved Rosie's health info.")).toBeVisible();
	const health = page.getByRole('region', { name: 'Health' });
	await expect(health).toContainText('Allergic to chicken.');
	await expect(health.getByRole('button', { name: 'Edit health info' })).toBeVisible();

	// A dated note.
	await health.getByRole('button', { name: 'Add a health note' }).click();
	const note = page.getByRole('dialog', { name: 'Add a health note for Rosie' });
	await note.getByRole('button', { name: 'Add note' }).click();
	await expect(note.getByText('Say what happened or what the vet said.')).toBeVisible();
	await note.getByLabel('Note').fill('Limping on the back left leg.');
	await note.getByRole('button', { name: 'Add note' }).click();
	await expect(note).toBeHidden();
	await expect(health.getByRole('list', { name: 'Health notes' })).toContainText(
		'Limping on the back left leg.'
	);

	// Two weights, a decimal comma in one; the latest shows how it changed.
	const weight = page.getByRole('region', { name: 'Weight' });
	await weight.getByRole('button', { name: 'Add weight' }).click();
	let sheet = page.getByRole('dialog', { name: "Add Rosie's weight" });
	await sheet.getByLabel('Weight (kg)').fill('twelve');
	await sheet.getByRole('button', { name: 'Add weight' }).click();
	await expect(sheet.getByText('Enter the weight in kg, such as 12.4.')).toBeVisible();
	await sheet.getByLabel('Weight (kg)').fill('11,8');
	const lastWeek = new Date(Date.parse(today()) - 7 * 86_400_000).toISOString().slice(0, 10);
	await sheet.getByLabel('Day').fill(lastWeek);
	await sheet.getByRole('button', { name: 'Add weight' }).click();
	await expect(sheet).toBeHidden();
	await weight.getByRole('button', { name: 'Add weight' }).click();
	sheet = page.getByRole('dialog', { name: "Add Rosie's weight" });
	await sheet.getByLabel('Weight (kg)').fill('12.4');
	await sheet.getByLabel(/Note/).fill('At the vet');
	await sheet.getByRole('button', { name: 'Add weight' }).click();
	await expect(sheet).toBeHidden();
	await expect(weight).toContainText('12.4 kg');
	await expect(weight).toContainText('up 0.6 kg since');
	await expect(weight.getByRole('list', { name: 'Weights' }).getByRole('listitem')).toHaveCount(2);

	// Changing one, then deleting it, confirmed by name.
	await weight.getByRole('button', { name: /^11\.8 kg/ }).click();
	const edit = page.getByRole('dialog', { name: "Rosie's weight" });
	await edit.getByLabel('Weight (kg)').fill('11.9');
	await edit.getByRole('button', { name: 'Save weight' }).click();
	await expect(edit).toBeHidden();
	await expect(weight).toContainText('up 0.5 kg since');
	await weight.getByRole('button', { name: /^11\.9 kg/ }).click();
	await page.getByRole('button', { name: 'Delete this weight' }).click();
	await page.getByRole('button', { name: 'Delete weight' }).click();
	await expect(page.getByText(/^Deleted the weight from/)).toBeVisible();
	await expect(weight.getByRole('list', { name: 'Weights' }).getByRole('listitem')).toHaveCount(1);
	await expect(weight).not.toContainText('since');
});

test('the weights page lists them all, newest first, and turns round', async ({
	page,
	baseURL
}) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	for (const [date, kg] of [
		['2026-01-10', 4],
		['2026-03-10', 7.5],
		['2026-02-10', 6],
		['2026-04-10', 9.25]
	] as const) {
		const response = await page.request.post(`/api/v1/dogs/${rosie!.id}/weights`, {
			headers: jsonHeaders(baseURL!),
			data: JSON.stringify({ date, kg })
		});
		expect(response.status()).toBe(201);
	}
	await page.goto(`/dogs/${rosie!.id}?tab=care`);
	await page.getByRole('link', { name: 'See all 4 weights' }).click();
	await expect(page).toHaveURL(`/dogs/${rosie!.id}/weights`);
	const rows = page.getByRole('list', { name: 'Weights' }).getByRole('listitem');
	await expect(rows).toHaveText([/^9\.25 kg/, /^7\.5 kg/, /^6 kg/, /^4 kg/]);
	await expect(rows.first()).toContainText('up 1.75 kg');
	await page.getByRole('button', { name: 'Show oldest first' }).click();
	await expect(rows).toHaveText([/^4 kg/, /^6 kg/, /^7\.5 kg/, /^9\.25 kg/]);
	await page.reload();
	await expect(rows).toHaveText([/^4 kg/, /^6 kg/, /^7\.5 kg/, /^9\.25 kg/]);
});

test('contacts from More, and the vet on the dog profile with Call', async ({ page, baseURL }) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	await page.goto(`/dogs/${rosie!.id}?tab=care`);
	const vet = page.getByRole('region', { name: 'Vet', exact: true });
	await vet.getByRole('button', { name: 'Add your vet' }).click();
	const sheet = page.getByRole('dialog', { name: 'Add a contact' });
	await expect(sheet.getByRole('radio', { name: 'Vet', exact: true })).toBeChecked();
	await sheet.getByLabel('Name').fill('Paws Vet Clinic');
	await sheet.getByLabel(/Phone/).fill('call us');
	await sheet.getByRole('button', { name: 'Add contact' }).click();
	await expect(sheet.getByText('Enter a phone number, such as 011 555 0123.')).toBeVisible();
	await sheet.getByLabel(/Phone/).fill('+27 11 555 0123');
	await sheet.getByRole('button', { name: 'Add contact' }).click();
	await expect(sheet).toBeHidden();
	await expect(vet.getByRole('link', { name: /Call/ })).toHaveAttribute('href', 'tel:+27115550123');

	await page.goto('/more');
	await page.getByRole('link', { name: /Contacts/ }).click();
	await expect(page).toHaveURL('/contacts');
	await page.getByRole('button', { name: 'Add a contact' }).click();
	const add = page.getByRole('dialog', { name: 'Add a contact' });
	await add.getByText('Walker', { exact: true }).click();
	await add.getByLabel('Name').fill('Ann, the walker');
	await add.getByLabel(/Email/).fill('ann@example.com');
	await add.getByLabel(/Address/).fill('12 Main Road\nRondebosch');
	await add.getByRole('button', { name: 'Add contact' }).click();
	await expect(add).toBeHidden();
	// Vets first.
	await expect(page.getByRole('list', { name: 'Contacts' }).getByRole('heading')).toHaveText([
		'Paws Vet Clinic',
		'Ann, the walker'
	]);
	await expect(page.getByRole('link', { name: 'Email ann@example.com' })).toHaveAttribute(
		'href',
		'mailto:ann@example.com'
	);
	// The phones are Android, so Directions hands the address to their maps app.
	await expect(page.getByRole('link', { name: 'Directions to Ann, the walker' })).toHaveAttribute(
		'href',
		'geo:0,0?q=12%20Main%20Road%2C%20Rondebosch'
	);

	await page.getByRole('button', { name: 'Edit Ann, the walker' }).click();
	await page.getByRole('button', { name: 'Delete this contact' }).click();
	await page.getByRole('button', { name: 'Delete contact' }).click();
	await expect(page.getByText('Deleted “Ann, the walker”.')).toBeVisible();
	await expect(page.getByRole('list', { name: 'Contacts' }).getByRole('heading')).toHaveText([
		'Paws Vet Clinic'
	]);
	// The profile shows only vets.
	await page.getByRole('button', { name: 'Add a contact' }).click();
	await add.getByText('Grooming', { exact: true }).click();
	await add.getByLabel('Name').fill('Clip Joint');
	await add.getByRole('button', { name: 'Add contact' }).click();
	await expect(add).toBeHidden();
	await page.goto(`/dogs/${rosie!.id}?tab=care`);
	await expect(page.getByRole('region', { name: 'Vet', exact: true })).toContainText(
		'Paws Vet Clinic'
	);
	await expect(page.getByRole('region', { name: 'Vet', exact: true })).not.toContainText(
		'Clip Joint'
	);
});

test('a weight changed elsewhere is never overwritten without asking', async ({
	page,
	baseURL
}) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	const created = await page.request.post(`/api/v1/dogs/${rosie!.id}/weights`, {
		headers: jsonHeaders(baseURL!),
		data: JSON.stringify({ date: today(), kg: 10 })
	});
	const weight = (await created.json()) as { id: string; etag: string };
	await page.goto(`/dogs/${rosie!.id}?tab=care`);
	await page.getByRole('button', { name: /^10 kg/ }).click();
	const sheet = page.getByRole('dialog', { name: "Rosie's weight" });
	await sheet.getByLabel('Weight (kg)').fill('10.5');

	const elsewhere = await page.request.patch(`/api/v1/weights/${weight.id}`, {
		headers: { ...jsonHeaders(baseURL!), 'if-match': weight.etag },
		data: JSON.stringify({ kg: 10.2 })
	});
	expect(elsewhere.status()).toBe(200);

	await sheet.getByRole('button', { name: 'Save weight' }).click();
	await expect(sheet.getByText('Test owner changed this a moment ago.')).toBeVisible();
	await expect(sheet.getByLabel('Weight (kg)')).toHaveValue('10.5');
	await sheet.getByRole('button', { name: 'See their version' }).click();
	await expect(sheet.getByLabel('Weight (kg)')).toHaveValue('10.2');
});

async function secondPerson(browser: Browser, baseURL: string): Promise<Page> {
	const context = await browser.newContext({ baseURL, storageState: undefined });
	const page = await context.newPage();
	await blockMockFonts(page);
	return page;
}

test('scenario 9: an outsider reaches no record or contact by ID', async ({
	page,
	browser,
	baseURL
}) => {
	const [rosie] = await ownHousehold(page, baseURL!);
	const post = async (path: string, data: object) =>
		(await (
			await page.request.post(path, { headers: jsonHeaders(baseURL!), data: JSON.stringify(data) })
		).json()) as { id: string; etag: string };
	const weight = await post(`/api/v1/dogs/${rosie!.id}/weights`, { date: today(), kg: 10 });
	const note = await post(`/api/v1/dogs/${rosie!.id}/health-notes`, {
		date: today(),
		text: 'Limping.'
	});
	const contact = await post('/api/v1/contacts', { kind: 'vet', name: 'Paws' });

	const outsider = await secondPerson(browser, baseURL!);
	await ownHousehold(outsider, baseURL!, { dogs: [], name: 'The Others' });
	const headers = (etag: string) => ({ ...jsonHeaders(baseURL!), 'if-match': etag });
	expect((await outsider.request.get(`/api/v1/dogs/${rosie!.id}/weights`)).status()).toBe(404);
	expect((await outsider.request.get(`/api/v1/dogs/${rosie!.id}/health-notes`)).status()).toBe(404);
	const add = await outsider.request.post(`/api/v1/dogs/${rosie!.id}/weights`, {
		headers: jsonHeaders(baseURL!),
		data: JSON.stringify({ date: today(), kg: 1 })
	});
	expect(add.status()).toBe(404);
	for (const [path, record, body] of [
		['/api/v1/weights/', weight, { kg: 1 }],
		['/api/v1/health-notes/', note, { text: 'Taken.' }],
		['/api/v1/contacts/', contact, { name: 'Taken' }]
	] as const) {
		expect((await outsider.request.get(path + record.id)).status()).toBe(404);
		const change = await outsider.request.patch(path + record.id, {
			headers: headers(record.etag),
			data: JSON.stringify(body)
		});
		expect(change.status()).toBe(404);
		const remove = await outsider.request.delete(path + record.id, {
			headers: { origin: baseURL!, 'if-match': record.etag }
		});
		expect(remove.status()).toBe(404);
		expect((await page.request.get(path + record.id)).status()).toBe(200);
	}
	expect(await (await outsider.request.get('/api/v1/contacts')).json()).toEqual({ contacts: [] });
	await outsider.context().close();
});
