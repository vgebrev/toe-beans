// Accessibility checks that can run unattended (S13.4; ui.md §7): at 200% text size, as
// Android's font size setting gives an installed app (app.html's `text-scale` meta scales the
// root font), no page scrolls sideways. TalkBack is tried by hand on a phone.
import { expect, test, type Page } from '@playwright/test';
import {
	addDog,
	blockMockFonts,
	createHousehold,
	dayFromToday,
	jsonHeaders,
	newPerson,
	signIn
} from './mock-sign-in.js';
import { fakePushInBrowser, fakeSubscription } from './push-service.js';

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeEach(({ page }) => blockMockFonts(page));

const pages = [
	'/',
	'/plan',
	'/history',
	'/care',
	'/more',
	'/library',
	'/cues',
	'/contacts',
	'/dogs',
	'/household',
	'/settings/notifications',
	'/plan/new',
	'/care/new',
	'/privacy',
	'/terms'
];

async function at200Percent(page: Page) {
	await page.addInitScript(() => {
		document.addEventListener('DOMContentLoaded', () => {
			document.documentElement.style.fontSize = '200%';
		});
	});
}

test('at 200% text size, no page scrolls sideways', async ({ page, baseURL }) => {
	await signIn(page, newPerson('owner'));
	await createHousehold(page, baseURL!);
	const rosie = await addDog(page, baseURL!, { name: 'Rosie' });
	// The profile's care records and a contact, so their cards are on the pages (D51).
	for (const [path, body] of [
		[
			'/api/v1/contacts',
			{
				kind: 'grooming',
				name: 'Clip Joint',
				phone: '+27 11 555 0123',
				email: 'hello@example.com',
				address: '12 Main Road, Rondebosch'
			}
		],
		[`/api/v1/dogs/${rosie.id}/weights`, { date: dayFromToday(-1), kg: 12.4, note: 'At the vet' }],
		[`/api/v1/dogs/${rosie.id}/health-notes`, { date: dayFromToday(-1), text: 'Limping.' }]
	] as const) {
		const response = await page.request.post(path, {
			headers: jsonHeaders(baseURL!),
			data: JSON.stringify(body)
		});
		expect(response.status()).toBe(201);
	}
	// A goal with a long context, on the profile, its page and the exercise's Progress (D52).
	const goal = await page.request.post(`/api/v1/dogs/${rosie.id}/goals`, {
		headers: jsonHeaders(baseURL!),
		data: JSON.stringify({
			exerciseId: 'recall-basics',
			stage: 'developing',
			context: 'In the back garden with the neighbours’ dogs barking over the fence'
		})
	});
	expect(goal.status()).toBe(201);
	const { id: goalId } = (await goal.json()) as { id: string };
	await at200Percent(page);

	const wide: string[] = [];
	const dogPages = ['', '/weights', '/health'].map((p) => `/dogs/${rosie.id}${p}`);
	for (const path of [...pages, ...dogPages, `/goals/${goalId}`, '/library/recall-basics']) {
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		if (overflow > 0) wide.push(`${path} (${overflow} px)`);
	}
	expect(wide).toEqual([]);
});

test("at 200% text size, Today's cards keep their titles wide, beside Log and Overdue", async ({
	page,
	baseURL
}) => {
	await signIn(page, newPerson('owner'));
	await createHousehold(page, baseURL!);
	const dog = await addDog(page, baseURL!, { name: 'Rosie' });
	for (const [path, body] of [
		[
			'/api/v1/planned-sessions',
			{ dogId: dog.id, exerciseId: 'recall-basics', date: dayFromToday(0), times: ['00:00'] }
		],
		['/api/v1/care-tasks', { dogId: dog.id, category: 'vaccination', dueDate: dayFromToday(-2) }]
	] as const) {
		const response = await page.request.post(path, {
			headers: jsonHeaders(baseURL!),
			data: JSON.stringify(body)
		});
		expect(response.status()).toBe(201);
	}
	await at200Percent(page);
	await page.goto('/');

	const session = page.getByRole('link', { name: /Recall basics/ });
	const care = page.getByRole('link', { name: /Vaccination/ });
	await expect(care).toContainText('Overdue');
	const log = page.getByRole('button', { name: /^Log Recall basics/ });
	await expect(log).toBeVisible();

	// Each title has most of its card's width: the labels and Log moved out of its way.
	for (const [card, title] of [
		[session, session.getByText('Recall basics', { exact: true })],
		[care, care.getByText('Vaccination', { exact: true })]
	] as const) {
		const cardBox = (await card.boundingBox())!;
		const titleBox = (await title.boundingBox())!;
		expect(titleBox.width).toBeGreaterThan(cardBox.width * 0.5);
	}
	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
});

test('at 200% text size, Notifications with reminders on fits across', async ({
	page,
	baseURL
}) => {
	await signIn(page, newPerson('owner'));
	await createHousehold(page, baseURL!);
	await fakePushInBrowser(page, fakeSubscription());
	await at200Percent(page);
	await page.goto('/settings/notifications');
	await page.getByRole('switch', { name: /Push notifications/ }).click();
	await expect(page.getByLabel('Care reminder time')).toBeVisible();

	const overflow = await page.evaluate(
		() => document.documentElement.scrollWidth - document.documentElement.clientWidth
	);
	expect(overflow).toBeLessThanOrEqual(0);
	const time = (await page.getByLabel('Care reminder time').boundingBox())!;
	expect(time.x + time.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});
