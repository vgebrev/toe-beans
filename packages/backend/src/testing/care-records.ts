// In-memory doubles for the contact, weight and health note repositories, for unit tests of the
// use cases. The Mongo adapters have their own integration tests.
import type { ContactRepository, DogRecordRepository } from '../application/ports/index.js';
import { notFound, staleVersion } from '../application/errors.js';
import type { DogRecordBase, HealthNote, WeightEntry } from '../domain/care-record.js';
import type { Contact } from '../domain/contact.js';
import { err, ok } from '../domain/result.js';
import { versionedStore } from './versioned-store.js';

function removable<T extends { householdId: string; version: number }>(
	store: { items: Map<string, T>; inHousehold(h: string, id: string): T | undefined },
	resource: string
) {
	return async (householdId: string, id: string, expectedVersion: number) => {
		const item = store.inHousehold(householdId, id);
		if (!item) return err(notFound(resource));
		if (item.version !== expectedVersion) return err(staleVersion);
		store.items.delete(id);
		return ok(undefined);
	};
}

export function memoryContacts(now: () => Date): ContactRepository & { all(): Contact[] } {
	const store = versionedStore<Contact>(now, 'contact');
	return {
		all: () => structuredClone([...store.items.values()]),
		insert: async (contact) => store.insert(contact),
		findById: async (householdId, id) =>
			structuredClone(store.inHousehold(householdId, id) ?? null),
		list: async (householdId) =>
			structuredClone(
				[...store.items.values()]
					.filter((c) => c.householdId === householdId)
					.sort((a, b) => a.id.localeCompare(b.id))
			),
		update: async (householdId, id, expectedVersion, changes) =>
			store.update(householdId, id, expectedVersion, changes),
		delete: removable(store, 'contact')
	};
}

function memoryDogRecords<R extends DogRecordBase>(
	now: () => Date,
	resource: string
): DogRecordRepository<R> & { all(): R[] } {
	const store = versionedStore<R>(now, resource);
	const forDog = (householdId: string, dogId: string) =>
		[...store.items.values()].filter((r) => r.householdId === householdId && r.dogId === dogId);
	return {
		all: () => structuredClone([...store.items.values()]),
		insert: async (record) => store.insert(record),
		findById: async (householdId, id) =>
			structuredClone(store.inHousehold(householdId, id) ?? null),
		listForDog: async (householdId, dogId) =>
			structuredClone(
				forDog(householdId, dogId).sort(
					(a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)
				)
			),
		countForDog: async (householdId, dogId) => forDog(householdId, dogId).length,
		update: async (householdId, id, expectedVersion, changes) =>
			store.update(householdId, id, expectedVersion, changes),
		delete: removable(store, resource)
	};
}

export const memoryWeights = (now: () => Date) => memoryDogRecords<WeightEntry>(now, 'weight');
export const memoryHealthNotes = (now: () => Date) =>
	memoryDogRecords<HealthNote>(now, 'health note');
