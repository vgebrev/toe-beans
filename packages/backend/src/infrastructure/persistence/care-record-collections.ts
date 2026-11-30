// Mongo adapters for the household's contacts and each dog's weights and health notes
// (architecture §3.5, §4.4, D51), on HouseholdCollection so every call is scoped to the household.
// Indexes are created by migration 0019.
import type { Db } from 'mongodb';
import type {
	Clock,
	ContactRepository,
	DogRecordRepository
} from '../../application/ports/index.js';
import type { DogRecordBase, HealthNote, WeightEntry } from '../../domain/care-record.js';
import type { Contact } from '../../domain/contact.js';
import { ok } from '../../domain/result.js';
import { HouseholdCollection, type Stored } from './household-collection.js';

export const CONTACTS = 'contacts';
export const WEIGHTS = 'weights';
export const HEALTH_NOTES = 'healthNotes';

const SCHEMA = 1;

export type ContactDoc = Stored<Contact>;
export type WeightDoc = Stored<WeightEntry>;
export type HealthNoteDoc = Stored<HealthNote>;

const fromDoc = <T>({ _id, schemaVersion: _, ...rest }: Stored<T> & { _id: string }) =>
	({ id: _id, ...rest }) as unknown as T;

export const toContact = (doc: ContactDoc): Contact => fromDoc<Contact>(doc);
export const toWeight = (doc: WeightDoc): WeightEntry => fromDoc<WeightEntry>(doc);
export const toHealthNote = (doc: HealthNoteDoc): HealthNote => fromDoc<HealthNote>(doc);

export function mongoContacts(db: Db, clock: Clock): ContactRepository {
	const contacts = new HouseholdCollection<ContactDoc>(db.collection<ContactDoc>(CONTACTS), {
		resource: 'contact',
		schemaVersion: SCHEMA,
		clock
	});
	return {
		async insert({ id, householdId, ...fields }) {
			return toContact(await contacts.insert(householdId, id, fields));
		},
		async findById(householdId, id) {
			const doc = await contacts.findById(householdId, id);
			return doc && toContact(doc);
		},
		async list(householdId) {
			// UUIDv7 IDs sort by creation time.
			return (await contacts.find(householdId, {}, { sort: { _id: 1 } })).map(toContact);
		},
		async update(householdId, id, expectedVersion, changes) {
			const updated = await contacts.update(householdId, id, expectedVersion, changes);
			return updated.ok ? ok(toContact(updated.value)) : updated;
		},
		delete: (householdId, id, expectedVersion) => contacts.delete(householdId, id, expectedVersion)
	};
}

function mongoDogRecords<R extends DogRecordBase>(
	db: Db,
	clock: Clock,
	name: string,
	resource: string
): DogRecordRepository<R> {
	type Doc = Stored<R>;
	const records = new HouseholdCollection<Doc>(db.collection<Doc>(name), {
		resource,
		schemaVersion: SCHEMA,
		clock
	});
	const toRecord = (doc: Doc) => fromDoc<R>(doc as never);
	return {
		async insert({ id, householdId, ...fields }) {
			return toRecord(await records.insert(householdId, id, fields as never));
		},
		async findById(householdId, id) {
			const doc = await records.findById(householdId, id);
			return doc && toRecord(doc);
		},
		async listForDog(householdId, dogId) {
			const docs = await records.find(householdId, { dogId } as never, {
				sort: { date: -1, _id: -1 }
			});
			return docs.map(toRecord);
		},
		countForDog: (householdId, dogId) => records.count(householdId, { dogId } as never),
		async update(householdId, id, expectedVersion, changes) {
			const updated = await records.update(householdId, id, expectedVersion, changes as never);
			return updated.ok ? ok(toRecord(updated.value)) : updated;
		},
		delete: (householdId, id, expectedVersion) => records.delete(householdId, id, expectedVersion)
	};
}

export const mongoWeights = (db: Db, clock: Clock) =>
	mongoDogRecords<WeightEntry>(db, clock, WEIGHTS, 'weight');
export const mongoHealthNotes = (db: Db, clock: Clock) =>
	mongoDogRecords<HealthNote>(db, clock, HEALTH_NOTES, 'health note');
