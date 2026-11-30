import { beforeAll, describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/mongo.js';
import type { NewContact } from '../../application/ports/index.js';
import type { PlainDate } from '../../domain/calendar.js';
import type { WeightEntry } from '../../domain/care-record.js';
import { createIdGenerator, type Id } from '../../domain/id.js';
import { manualClock } from '../../testing/clock.js';
import { householdIsolationSuite } from '../../testing/household-isolation.js';
import {
	CONTACTS,
	HEALTH_NOTES,
	WEIGHTS,
	mongoContacts,
	mongoHealthNotes,
	mongoWeights
} from './care-record-collections.js';
import { migrate, migrations } from './migrations/index.js';

const db = useTestDatabase();
const ids = createIdGenerator(Date.now);
const at = new Date('2026-11-29T08:00:00Z');
const clock = manualClock(at);

beforeAll(async () => {
	await migrate(db.mongo.db, migrations, { clock: manualClock() });
});

const contacts = () => mongoContacts(db.mongo.db, clock);
const weights = () => mongoWeights(db.mongo.db, clock);
const notes = () => mongoHealthNotes(db.mongo.db, clock);

const newContact = (householdId: Id, overrides: Partial<NewContact> = {}): NewContact => ({
	id: ids.next(),
	householdId,
	kind: 'vet',
	name: 'Paws Vet',
	updatedBy: ids.next(),
	...overrides
});

const newWeight = (
	householdId: Id,
	dogId: Id,
	date: string,
	grams = 12_000
): Omit<WeightEntry, 'version' | 'createdAt' | 'updatedAt'> => ({
	id: ids.next(),
	householdId,
	dogId,
	date: date as PlainDate,
	grams,
	recordedBy: ids.next(),
	updatedBy: ids.next()
});

const version = (collection: string) => async (id: Id) =>
	(await db.mongo.db.collection(collection).findOne({ _id: id as never }))!.version as number;

describe('mongoContacts', () => {
	it('stores a contact with the common fields, and updates and deletes at its version', async () => {
		const household = ids.next();
		const contact = newContact(household, { phone: '011 555 0123' });
		const inserted = await contacts().insert(contact);
		expect(inserted).toEqual({ ...contact, version: 1, createdAt: at, updatedAt: at });
		expect(
			await db.mongo.db.collection(CONTACTS).findOne({ _id: contact.id as never })
		).toMatchObject({ householdId: household, schemaVersion: 1 });
		const updated = await contacts().update(household, contact.id, 1, {
			phone: undefined,
			updatedBy: contact.updatedBy
		});
		expect(updated.ok && updated.value).not.toHaveProperty('phone');
		expect(await contacts().delete(household, contact.id, 1)).toMatchObject({
			ok: false,
			error: { kind: 'stale-version' }
		});
		expect(await contacts().delete(household, contact.id, 2)).toEqual({
			ok: true,
			value: undefined
		});
	});
});

describe('mongoWeights', () => {
	it("lists a dog's entries newest day first, the later-added first within a day", async () => {
		const household = ids.next();
		const dog = ids.next();
		const other = ids.next();
		const first = await weights().insert(newWeight(household, dog, '2026-11-10'));
		const sameDay = await weights().insert(newWeight(household, dog, '2026-11-10'));
		const latest = await weights().insert(newWeight(household, dog, '2026-11-20'));
		await weights().insert(newWeight(household, other, '2026-11-25'));
		expect((await weights().listForDog(household, dog)).map((w) => w.id)).toEqual([
			latest.id,
			sameDay.id,
			first.id
		]);
		expect(await weights().countForDog(household, dog)).toBe(3);
	});

	it('reads the list from the index', async () => {
		const household = ids.next();
		const dog = ids.next();
		await weights().insert(newWeight(household, dog, '2026-11-10'));
		const plan = await db.mongo.db
			.collection(WEIGHTS)
			.find({ householdId: household, dogId: dog })
			.sort({ date: -1, _id: -1 })
			.explain();
		expect(JSON.stringify(plan.queryPlanner.winningPlan)).toContain('IXSCAN');
		expect(JSON.stringify(plan.queryPlanner.winningPlan)).not.toContain('SORT');
	});
});

householdIsolationSuite('mongoContacts', () => {
	const repo = contacts();
	const v = version(CONTACTS);
	return {
		create: async (householdId) => (await repo.insert(newContact(householdId))).id,
		read: (householdId, id) => repo.findById(householdId, id),
		list: async (householdId) => (await repo.list(householdId)).map((c) => c.id),
		update: async (householdId, id) =>
			repo.update(householdId, id, await v(id), { name: 'Taken', updatedBy: id }),
		remove: async (householdId, id) => repo.delete(householdId, id, await v(id))
	};
});

const dogId = ids.next();

householdIsolationSuite('mongoWeights', () => {
	const repo = weights();
	const v = version(WEIGHTS);
	return {
		create: async (householdId) =>
			(await repo.insert(newWeight(householdId, dogId, '2026-11-20'))).id,
		read: (householdId, id) => repo.findById(householdId, id),
		list: async (householdId) => (await repo.listForDog(householdId, dogId)).map((w) => w.id),
		update: async (householdId, id) =>
			repo.update(householdId, id, await v(id), { grams: 1, updatedBy: id }),
		remove: async (householdId, id) => repo.delete(householdId, id, await v(id))
	};
});

householdIsolationSuite('mongoHealthNotes', () => {
	const repo = notes();
	const v = version(HEALTH_NOTES);
	return {
		create: async (householdId) =>
			(
				await repo.insert({
					id: ids.next(),
					householdId,
					dogId,
					date: '2026-11-20' as PlainDate,
					text: 'Limping.',
					recordedBy: ids.next(),
					updatedBy: ids.next()
				})
			).id,
		read: (householdId, id) => repo.findById(householdId, id),
		list: async (householdId) => (await repo.listForDog(householdId, dogId)).map((n) => n.id),
		update: async (householdId, id) =>
			repo.update(householdId, id, await v(id), { text: 'Taken', updatedBy: id }),
		remove: async (householdId, id) => repo.delete(householdId, id, await v(id))
	};
});
