import { describe, expect, it } from 'vitest';
import { createContacts } from '../application/care/contacts.js';
import { createHealthNotes, createWeights } from '../application/care/dog-records.js';
import { createIdGenerator, type Id } from '../domain/id.js';
import { memoryUsers } from '../testing/auth.js';
import { memoryContacts, memoryHealthNotes, memoryWeights } from '../testing/care-records.js';
import { manualClock } from '../testing/clock.js';
import { memoryDogs } from '../testing/dogs.js';
import { silentLogger } from '../testing/logger.js';
import { memberViewer, noHousehold } from '../testing/viewers.js';
import { createContactsHttp, createHealthNotesHttp, createWeightsHttp } from './care-records.js';

const at = new Date('2026-11-29T08:00:00Z');
const viewer = memberViewer('h1');
const outsider = memberViewer('h2');

async function setup() {
	const clock = manualClock(at);
	const now = () => clock.now();
	const users = memoryUsers();
	await users.insert({
		id: 'u' as Id,
		identities: [],
		email: 'sam@example.com',
		displayName: 'Sam',
		displayNameSource: 'user',
		version: 1,
		createdAt: at,
		updatedAt: at
	});
	const ids = createIdGenerator(() => now().getTime());
	const dogs = memoryDogs(now);
	const dog = await dogs.insert({
		id: ids.next(),
		householdId: 'h1' as Id,
		name: 'Ripley',
		photo: { photoId: ids.next(), updatedAt: at },
		accent: 0
	});
	const ports = {
		dogs,
		users,
		clock,
		ids,
		logger: silentLogger,
		contacts: memoryContacts(now),
		weights: memoryWeights(now),
		healthNotes: memoryHealthNotes(now)
	};
	return {
		dog,
		contacts: createContactsHttp(createContacts(ports)),
		weights: createWeightsHttp(createWeights(ports)),
		notes: createHealthNotesHttp(createHealthNotes(ports))
	};
}

describe('contacts http', () => {
	it('adds, lists, changes and deletes a contact, each change against its ETag', async () => {
		const { contacts } = await setup();
		const created = await contacts.create(viewer, {
			body: { kind: 'vet', name: 'Paws Vet', phone: '011 555 0123', email: null }
		});
		expect(created).toMatchObject({
			status: 201,
			headers: { etag: '"1"' },
			body: { kind: 'vet', name: 'Paws Vet', phone: '011 555 0123', updatedBy: 'Sam', etag: '"1"' }
		});
		expect(created.body).not.toHaveProperty('email');
		const { id } = created.body as { id: string };
		expect((await contacts.list(viewer)).body).toEqual({ contacts: [created.body] });

		expect(await contacts.update(viewer, { id, ifMatch: null, body: { name: 'X' } })).toMatchObject(
			{ status: 428 }
		);
		const changed = await contacts.update(viewer, {
			id,
			ifMatch: '"1"',
			body: { name: 'Paws Vet Clinic' }
		});
		expect(changed).toMatchObject({ status: 200, body: { name: 'Paws Vet Clinic', etag: '"2"' } });
		expect(await contacts.remove(viewer, { id, ifMatch: '"1"' })).toMatchObject({ status: 412 });
		expect(await contacts.remove(viewer, { id, ifMatch: '"2"' })).toMatchObject({ status: 204 });
	});

	it('refuses a contact with unknown fields, and answers 404 outside the household', async () => {
		const { contacts } = await setup();
		expect(
			await contacts.create(viewer, { body: { kind: 'vet', name: 'V', fax: '1' } })
		).toMatchObject({ status: 400 });
		const created = await contacts.create(viewer, { body: { kind: 'vet', name: 'V' } });
		const { id } = created.body as { id: string };
		expect(await contacts.get(outsider, { id })).toMatchObject({ status: 404 });
		expect(await contacts.list(noHousehold)).toMatchObject({ status: 404 });
	});
});

describe('weights and health notes http', () => {
	it('adds a weight under the dog in kg and lists them newest first', async () => {
		const { weights, dog } = await setup();
		const created = await weights.create(viewer, {
			dogId: dog.id,
			body: { date: '2026-11-28', kg: 12.4, note: 'Vet scale' }
		});
		expect(created).toMatchObject({
			status: 201,
			body: { dogId: dog.id, date: '2026-11-28', kg: 12.4, note: 'Vet scale', recordedBy: 'Sam' }
		});
		await weights.create(viewer, { dogId: dog.id, body: { date: '2026-11-29', kg: 12.6 } });
		const listed = (await weights.list(viewer, { dogId: dog.id })).body as {
			weights: { kg: number }[];
		};
		expect(listed.weights.map((w) => w.kg)).toEqual([12.6, 12.4]);
	});

	it('answers 404 for another household’s dog, and 400 for a bad weight', async () => {
		const { weights, dog } = await setup();
		expect(await weights.list(outsider, { dogId: dog.id })).toMatchObject({ status: 404 });
		expect(
			await weights.create(outsider, { dogId: dog.id, body: { date: '2026-11-29', kg: 5 } })
		).toMatchObject({ status: 404 });
		expect(
			await weights.create(viewer, { dogId: dog.id, body: { date: '2026-11-29', kg: '5' } })
		).toMatchObject({ status: 400 });
		expect(
			await weights.create(viewer, { dogId: dog.id, body: { date: '2026-11-29', kg: 500 } })
		).toMatchObject({ status: 400, body: { errors: { kg: [expect.any(String)] } } });
	});

	it('changes and deletes a health note against its ETag', async () => {
		const { notes, dog } = await setup();
		const created = await notes.create(viewer, {
			dogId: dog.id,
			body: { date: '2026-11-29', text: 'Limping.' }
		});
		const { id } = created.body as { id: string };
		expect(
			await notes.update(viewer, { id, ifMatch: '"1"', body: { text: 'Better.' } })
		).toMatchObject({ status: 200, body: { text: 'Better.', etag: '"2"' } });
		expect(await notes.update(outsider, { id, ifMatch: '"2"', body: { text: 'x' } })).toMatchObject(
			{ status: 404 }
		);
		expect(await notes.remove(viewer, { id, ifMatch: '"2"' })).toMatchObject({ status: 204 });
	});
});
