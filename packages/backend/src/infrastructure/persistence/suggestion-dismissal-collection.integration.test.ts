import { beforeAll, describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/mongo.js';
import { createIdGenerator, type Id } from '../../domain/id.js';
import { manualClock } from '../../testing/clock.js';
import { householdIsolationSuite } from '../../testing/household-isolation.js';
import { migrate, migrations } from './migrations/index.js';
import {
	SUGGESTION_DISMISSALS,
	mongoSuggestionDismissals
} from './suggestion-dismissal-collection.js';

const db = useTestDatabase();
const ids = createIdGenerator(Date.now);
const clock = manualClock('2026-12-01T08:00:00Z');

beforeAll(async () => {
	await migrate(db.mongo.db, migrations, { clock: manualClock() });
});

const dismissals = () => mongoSuggestionDismissals(db.mongo.db, clock);

describe('mongoSuggestionDismissals', () => {
	it('keeps one dismissal per dog and key, with the common fields', async () => {
		const household = ids.next();
		const dog = ids.next();
		await dismissals().add(household, dog, 'exercise:name-game', ids.next());
		await dismissals().add(household, dog, 'exercise:name-game', ids.next());
		await dismissals().add(household, dog, 'checkpoint:puppy-class', ids.next());
		expect(await dismissals().listForDog(household, dog)).toEqual([
			'exercise:name-game',
			'checkpoint:puppy-class'
		]);
		expect(await dismissals().listForDog(household, ids.next())).toEqual([]);
		expect(
			await db.mongo.db
				.collection(SUGGESTION_DISMISSALS)
				.findOne({ householdId: household, key: 'exercise:name-game' })
		).toMatchObject({ dogId: dog, version: 1, schemaVersion: 1, createdAt: clock.now() });
	});

	it('takes two people dismissing the same suggestion at once as one', async () => {
		const household = ids.next();
		const dog = ids.next();
		await Promise.all(
			Array.from({ length: 5 }, () =>
				dismissals().add(household, dog, 'exercise:settle-on-a-mat', ids.next())
			)
		);
		expect(await dismissals().listForDog(household, dog)).toEqual(['exercise:settle-on-a-mat']);
	});

	it('brings back only that dog’s suggestion, and only in its household', async () => {
		const household = ids.next();
		const [rosie, miso] = [ids.next(), ids.next()];
		await dismissals().add(household, rosie, 'exercise:name-game', ids.next());
		await dismissals().add(household, miso, 'exercise:name-game', ids.next());
		await dismissals().remove(ids.next(), rosie, 'exercise:name-game');
		expect(await dismissals().listForDog(household, rosie)).toEqual(['exercise:name-game']);
		await dismissals().remove(household, rosie, 'exercise:name-game');
		await dismissals().remove(household, rosie, 'exercise:name-game');
		expect(await dismissals().listForDog(household, rosie)).toEqual([]);
		expect(await dismissals().listForDog(household, miso)).toEqual(['exercise:name-game']);
	});
});

// The dog's ID stands for the item: a dismissal is reached only through its dog.
householdIsolationSuite('mongoSuggestionDismissals', () => ({
	async create(householdId) {
		const dog = ids.next();
		await dismissals().add(householdId, dog, 'exercise:name-game', ids.next());
		return dog;
	},
	async read(householdId, dog: Id) {
		const keys = await dismissals().listForDog(householdId, dog);
		return keys.length > 0 ? keys : null;
	}
}));
