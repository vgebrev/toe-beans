// Storage for the household's contacts and each dog's weights and health notes (architecture §4.4,
// D51). Every method takes the household, so no call can reach another household's record by ID.
import type { HealthNote, WeightEntry, DogRecordBase } from '../../domain/care-record.js';
import type { Contact, ContactDetails } from '../../domain/contact.js';
import type { Id } from '../../domain/id.js';
import type { Result } from '../../domain/result.js';
import type { NotFoundError, StaleVersionError } from '../errors.js';

type WriteResult<T> = Promise<Result<T, NotFoundError | StaleVersionError>>;

export type NewContact = Omit<Contact, 'version' | 'createdAt' | 'updatedAt'>;

/** A field set to undefined is removed. */
export type ContactChanges = { [K in keyof ContactDetails]?: ContactDetails[K] } & {
	updatedBy: Id;
};

export interface ContactRepository {
	insert(contact: NewContact): Promise<Contact>;
	findById(householdId: Id, id: Id): Promise<Contact | null>;
	/** In the order they were added. */
	list(householdId: Id): Promise<Contact[]>;
	/** Applies `changes` if the contact is still at `expectedVersion` (NFR-13). */
	update(
		householdId: Id,
		id: Id,
		expectedVersion: number,
		changes: ContactChanges
	): WriteResult<Contact>;
	delete(householdId: Id, id: Id, expectedVersion: number): WriteResult<void>;
}

/** A dog's weights or health notes: the same storage, different details. */
export interface DogRecordRepository<R extends DogRecordBase> {
	insert(record: Omit<R, 'version' | 'createdAt' | 'updatedAt'>): Promise<R>;
	findById(householdId: Id, id: Id): Promise<R | null>;
	/** The dog's records, newest day first, the later-added first within a day. */
	listForDog(householdId: Id, dogId: Id): Promise<R[]>;
	countForDog(householdId: Id, dogId: Id): Promise<number>;
	/** A field set to undefined is removed. */
	update(
		householdId: Id,
		id: Id,
		expectedVersion: number,
		changes: Partial<Omit<R, keyof DogRecordBase>> & { date?: R['date']; updatedBy: Id }
	): WriteResult<R>;
	delete(householdId: Id, id: Id, expectedVersion: number): WriteResult<void>;
}

export type WeightRepository = DogRecordRepository<WeightEntry>;
export type HealthNoteRepository = DogRecordRepository<HealthNote>;
