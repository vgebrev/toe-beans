import { describe, expect, it } from 'vitest';
import { WEIGHTS_MAX } from '../../domain/care-record.js';
import { CONTACTS_MAX } from '../../domain/contact.js';
import { createIdGenerator, type Id } from '../../domain/id.js';
import type { User } from '../../domain/user.js';
import { memoryUsers } from '../../testing/auth.js';
import { memoryContacts, memoryHealthNotes, memoryWeights } from '../../testing/care-records.js';
import { manualClock } from '../../testing/clock.js';
import { memoryDogs } from '../../testing/dogs.js';
import { silentLogger } from '../../testing/logger.js';
import type { MemberContext } from '../auth/auth.js';
import { createContacts } from './contacts.js';
import { createHealthNotes, createWeights } from './dog-records.js';

const at = new Date('2026-11-29T08:00:00Z');
const person = (id: string, displayName: string): User => ({
	id: id as Id,
	identities: [],
	email: `${id}@example.com`,
	displayName,
	displayNameSource: 'user',
	version: 1,
	createdAt: at,
	updatedAt: at
});
const ctx = (userId: string, householdId = 'h1'): MemberContext => ({
	userId: userId as Id,
	householdId: householdId as Id,
	role: 'caregiver'
});
const sam = ctx('sam');
const alex = ctx('alex');
const outsider = ctx('out', 'h9');

async function setup() {
	const clock = manualClock(at);
	const now = () => clock.now();
	const users = memoryUsers();
	for (const u of [person('sam', 'Sam'), person('alex', 'Alex')]) await users.insert(u);
	const ids = createIdGenerator(() => now().getTime());
	const dogs = memoryDogs(now);
	const dog = (name: string, archivedAt?: Date) =>
		dogs.insert({
			id: ids.next(),
			householdId: 'h1' as Id,
			name,
			photo: { photoId: ids.next(), updatedAt: at },
			accent: 0,
			...(archivedAt && { archivedAt })
		});
	const ripley = await dog('Ripley');
	const old = await dog('Old', at);
	const contactRepo = memoryContacts(now);
	const weightRepo = memoryWeights(now);
	const ports = {
		dogs,
		users,
		clock,
		ids,
		logger: silentLogger,
		contacts: contactRepo,
		weights: weightRepo,
		healthNotes: memoryHealthNotes(now)
	};
	return {
		clock,
		ripley,
		old,
		weightRepo,
		contacts: createContacts(ports),
		weights: createWeights(ports),
		notes: createHealthNotes(ports)
	};
}

describe('contacts', () => {
	it('adds a contact with who saved it, and lists vets first, then by name', async () => {
		const { contacts } = await setup();
		const added = await contacts.create(sam, {
			kind: 'vet',
			name: 'Paws Vet',
			phone: '011 555 0123'
		});
		expect(added).toMatchObject({
			ok: true,
			value: {
				contact: { kind: 'vet', name: 'Paws Vet', phone: '011 555 0123', updatedBy: 'sam' },
				updatedByName: 'Sam'
			}
		});
		await contacts.create(alex, { kind: 'other', name: 'Ann the sitter' });
		await contacts.create(alex, { kind: 'grooming', name: 'Clip Joint' });
		await contacts.create(alex, { kind: 'vet', name: 'Acorn Vets' });
		expect((await contacts.list(sam)).map((v) => v.contact.name)).toEqual([
			'Acorn Vets',
			'Paws Vet',
			'Clip Joint',
			'Ann the sitter'
		]);
		expect(await contacts.list(outsider)).toEqual([]);
	});

	it('changes a contact against its version, and clears a field sent as null', async () => {
		const { contacts } = await setup();
		const added = await contacts.create(sam, { kind: 'vet', name: 'Paws', phone: '011 555 0123' });
		const id = added.ok ? added.value.contact.id : '';
		const changed = await contacts.update(alex, {
			id,
			expectedVersion: 1,
			details: { name: 'Paws Vet Clinic', phone: null }
		});
		expect(changed).toMatchObject({
			ok: true,
			value: { contact: { name: 'Paws Vet Clinic', version: 2 }, updatedByName: 'Alex' }
		});
		expect(changed.ok && changed.value.contact).not.toHaveProperty('phone');
		expect(
			await contacts.update(sam, { id, expectedVersion: 1, details: { name: 'Late' } })
		).toEqual({ ok: false, error: { kind: 'stale-version' } });
	});

	it("can't reach another household's contact by ID", async () => {
		const { contacts } = await setup();
		const added = await contacts.create(sam, { kind: 'vet', name: 'Paws' });
		const id = added.ok ? added.value.contact.id : '';
		const notFound = { ok: false, error: { kind: 'not-found', resource: 'contact' } };
		expect(await contacts.get(outsider, id)).toEqual(notFound);
		expect(
			await contacts.update(outsider, { id, expectedVersion: 1, details: { name: 'Mine' } })
		).toEqual(notFound);
		expect(await contacts.remove(outsider, { id, expectedVersion: 1 })).toEqual(notFound);
		expect(await contacts.remove(sam, { id, expectedVersion: 1 })).toEqual({
			ok: true,
			value: undefined
		});
		expect(await contacts.get(sam, id)).toEqual(notFound);
	});

	it(`keeps a household to ${CONTACTS_MAX} contacts`, async () => {
		const { contacts } = await setup();
		for (let i = 0; i < CONTACTS_MAX; i++)
			await contacts.create(sam, { kind: 'other', name: `C${i}` });
		expect(await contacts.create(sam, { kind: 'vet', name: 'One more' })).toMatchObject({
			ok: false,
			error: { kind: 'validation' }
		});
	});
});

describe('weights and health notes', () => {
	it('records a weight for a dog with who recorded it, and lists newest day first', async () => {
		const { weights, ripley } = await setup();
		const first = await weights.create(sam, ripley.id, { date: '2026-11-01', kg: 11.2 });
		expect(first).toMatchObject({
			ok: true,
			value: {
				record: { dogId: ripley.id, date: '2026-11-01', grams: 11_200, recordedBy: 'sam' },
				recordedByName: 'Sam'
			}
		});
		await weights.create(alex, ripley.id, { date: '2026-11-20', kg: 12.4, note: 'Vet scale' });
		await weights.create(alex, ripley.id, { date: '2026-11-10', kg: 11.8 });
		const listed = await weights.list(sam, ripley.id);
		expect(listed.ok && listed.value.map((v) => v.record.date)).toEqual([
			'2026-11-20',
			'2026-11-10',
			'2026-11-01'
		]);
	});

	it("reads an archived dog's records, but adds none to them", async () => {
		const { weights, notes, old } = await setup();
		expect(await weights.list(sam, old.id)).toEqual({ ok: true, value: [] });
		expect(await notes.create(sam, old.id, { date: '2026-11-29', text: 'Fine.' })).toMatchObject({
			ok: false,
			error: { kind: 'validation', message: 'Bring Old back to add to their records.' }
		});
	});

	it("can't list, add to or change another household's dog's records", async () => {
		const { weights, notes, ripley } = await setup();
		const dogNotFound = { ok: false, error: { kind: 'not-found', resource: 'dog' } };
		expect(await weights.list(outsider, ripley.id)).toEqual(dogNotFound);
		expect(await weights.create(outsider, ripley.id, { date: '2026-11-29', kg: 5 })).toEqual(
			dogNotFound
		);
		expect(await weights.list(sam, 'not-an-id')).toEqual(dogNotFound);
		const note = await notes.create(sam, ripley.id, { date: '2026-11-29', text: 'Limping.' });
		const id = note.ok ? note.value.record.id : '';
		const noteNotFound = { ok: false, error: { kind: 'not-found', resource: 'health note' } };
		expect(await notes.get(outsider, id)).toEqual(noteNotFound);
		expect(
			await notes.update(outsider, { id, expectedVersion: 1, changes: { text: 'Mine' } })
		).toEqual(noteNotFound);
		expect(await notes.remove(outsider, { id, expectedVersion: 1 })).toEqual(noteNotFound);
	});

	it('changes a record against its version, keeping its dog and who recorded it', async () => {
		const { notes, ripley } = await setup();
		const note = await notes.create(sam, ripley.id, { date: '2026-11-28', text: 'Limping.' });
		const id = note.ok ? note.value.record.id : '';
		const changed = await notes.update(alex, {
			id,
			expectedVersion: 1,
			changes: { text: 'Limping; the vet says rest.' }
		});
		expect(changed).toMatchObject({
			ok: true,
			value: {
				record: { dogId: ripley.id, date: '2026-11-28', text: 'Limping; the vet says rest.' },
				recordedByName: 'Sam',
				updatedByName: 'Alex'
			}
		});
		expect(await notes.update(sam, { id, expectedVersion: 1, changes: { text: 'Late' } })).toEqual({
			ok: false,
			error: { kind: 'stale-version' }
		});
		expect(await notes.remove(sam, { id, expectedVersion: 2 })).toEqual({
			ok: true,
			value: undefined
		});
	});

	it('clears a weight’s note sent as null', async () => {
		const { weights, ripley } = await setup();
		const made = await weights.create(sam, ripley.id, { date: '2026-11-28', kg: 12, note: 'x' });
		const id = made.ok ? made.value.record.id : '';
		const changed = await weights.update(sam, { id, expectedVersion: 1, changes: { note: null } });
		expect(changed.ok && changed.value.record).not.toHaveProperty('note');
	});

	it(`keeps a dog to ${WEIGHTS_MAX} weights`, async () => {
		const { weights, weightRepo, ripley } = await setup();
		for (let i = 0; i < WEIGHTS_MAX; i++) {
			await weightRepo.insert({
				id: `${i}` as Id,
				householdId: 'h1' as Id,
				dogId: ripley.id,
				date: ripley.createdAt.toISOString().slice(0, 10) as never,
				grams: 1000,
				recordedBy: 'sam' as Id,
				updatedBy: 'sam' as Id
			});
		}
		expect(await weights.create(sam, ripley.id, { date: '2026-11-29', kg: 5 })).toMatchObject({
			ok: false,
			error: { kind: 'validation', message: `A dog can have up to ${WEIGHTS_MAX} weights.` }
		});
	});
});
