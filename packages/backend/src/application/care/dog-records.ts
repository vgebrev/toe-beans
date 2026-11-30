// A dog's care records (architecture §5.2, D51, FR-15): its weights and dated health notes. Any
// member reads a dog's records, archived dogs' too; new ones are for current dogs only, as for every
// entry (D24, D30). A record stays with its dog: an edit changes the day and details, never the dog.
// Edits and deletes carry the version they were based on (NFR-13); a delete is confirmed in the UI
// first (ui.md §5.3) and is final, as for a cue.
import {
	cleanHealthNote,
	cleanWeight,
	HEALTH_NOTES_MAX,
	WEIGHTS_MAX,
	type DogRecordBase,
	type HealthNote,
	type HealthNoteInput,
	type WeightEntry,
	type WeightInput
} from '../../domain/care-record.js';
import type { ValidationError } from '../../domain/errors.js';
import { validationError } from '../../domain/errors.js';
import { isId } from '../../domain/id.js';
import { err, ok, type Result } from '../../domain/result.js';
import type { MemberContext } from '../auth/auth.js';
import { notFound, type NotFoundError, type StaleVersionError } from '../errors.js';
import { namesOf } from '../names.js';
import type { DogRecordRepository, Ports } from '../ports/index.js';

/** A record with the names of who recorded it and who changed it last. */
export interface RecordView<R> {
	record: R;
	recordedByName: string;
	updatedByName: string;
}

interface RecordKind<R extends DogRecordBase, Input, Details> {
	resource: string;
	/** Per dog. */
	max: number;
	/** "weights", for the message at the cap. */
	plural: string;
	repository: DogRecordRepository<R>;
	clean(input: Input, base: Partial<Details>, now: Date): Result<Details, ValidationError>;
	/** The record's details, each key present, so an undefined one is removed. */
	changes(details: Details): Partial<Omit<R, keyof DogRecordBase>> & { date: R['date'] };
}

export type DogRecords<R, Input> = {
	list(ctx: MemberContext, dogId: string): Promise<Result<RecordView<R>[], NotFoundError>>;
	get(ctx: MemberContext, id: string): Promise<Result<RecordView<R>, NotFoundError>>;
	create(
		ctx: MemberContext,
		dogId: string,
		input: Input
	): Promise<Result<RecordView<R>, ValidationError | NotFoundError>>;
	update(
		ctx: MemberContext,
		input: { id: string; expectedVersion: number; changes: Input }
	): Promise<Result<RecordView<R>, ValidationError | NotFoundError | StaleVersionError>>;
	remove(
		ctx: MemberContext,
		input: { id: string; expectedVersion: number }
	): Promise<Result<void, NotFoundError | StaleVersionError>>;
};

type Deps = Pick<Ports, 'dogs' | 'users' | 'clock' | 'ids' | 'logger'>;

function dogRecords<R extends DogRecordBase, Input, Details extends object>(
	{ dogs, users, clock, ids, logger }: Deps,
	kind: RecordKind<R, Input, Details>
): DogRecords<R, Input> {
	const { repository: records, resource } = kind;
	const log = logger.child({ component: `${resource}s`.replace(' ', '-') });

	async function views(list: readonly R[]): Promise<RecordView<R>[]> {
		const name = await namesOf(
			users,
			list.flatMap((r) => [r.recordedBy, r.updatedBy])
		);
		return list.map((record) => ({
			record,
			recordedByName: name(record.recordedBy),
			updatedByName: name(record.updatedBy)
		}));
	}
	const view = async (record: R) => (await views([record]))[0]!;

	const find = async (ctx: MemberContext, id: string) =>
		isId(id) ? records.findById(ctx.householdId, id) : null;
	const dogOf = async (ctx: MemberContext, dogId: string) =>
		isId(dogId) ? dogs.findById(ctx.householdId, dogId) : null;

	return {
		async list(ctx, dogId) {
			const dog = await dogOf(ctx, dogId);
			if (!dog) return err(notFound('dog'));
			return ok(await views(await records.listForDog(ctx.householdId, dog.id)));
		},

		async get(ctx, id) {
			const record = await find(ctx, id);
			return record ? ok(await view(record)) : err(notFound(resource));
		},

		async create(ctx, dogId, input) {
			const dog = await dogOf(ctx, dogId);
			if (!dog) return err(notFound('dog'));
			if (dog.archivedAt) {
				return err(validationError(`Bring ${dog.name} back to add to their records.`));
			}
			const details = kind.clean(input, {}, clock.now());
			if (!details.ok) return details;
			if ((await records.countForDog(ctx.householdId, dog.id)) >= kind.max) {
				return err(validationError(`A dog can have up to ${kind.max} ${kind.plural}.`));
			}
			const record = await records.insert({
				id: ids.next(),
				householdId: ctx.householdId,
				dogId: dog.id,
				recordedBy: ctx.userId,
				updatedBy: ctx.userId,
				...details.value
			} as unknown as Omit<R, 'version' | 'createdAt' | 'updatedAt'>);
			log.info(`${resource} recorded`, { householdId: ctx.householdId, dogId: dog.id });
			return ok(await view(record));
		},

		async update(ctx, input) {
			const record = await find(ctx, input.id);
			if (!record) return err(notFound(resource));
			const details = kind.clean(input.changes, record as unknown as Details, clock.now());
			if (!details.ok) return details;
			const updated = await records.update(ctx.householdId, record.id, input.expectedVersion, {
				...kind.changes(details.value),
				updatedBy: ctx.userId
			});
			if (!updated.ok) return updated;
			log.info(`${resource} changed`, { householdId: ctx.householdId, dogId: record.dogId });
			return ok(await view(updated.value));
		},

		async remove(ctx, input) {
			if (!isId(input.id)) return err(notFound(resource));
			const removed = await records.delete(ctx.householdId, input.id, input.expectedVersion);
			if (removed.ok) log.info(`${resource} deleted`, { householdId: ctx.householdId });
			return removed;
		}
	};
}

export type Weights = DogRecords<WeightEntry, WeightInput>;
export type HealthNotes = DogRecords<HealthNote, HealthNoteInput>;

export const createWeights = (ports: Deps & Pick<Ports, 'weights'>): Weights =>
	dogRecords(ports, {
		resource: 'weight',
		plural: 'weights',
		max: WEIGHTS_MAX,
		repository: ports.weights,
		clean: cleanWeight,
		changes: ({ date, grams, note }) => ({ date, grams, note })
	});

export const createHealthNotes = (ports: Deps & Pick<Ports, 'healthNotes'>): HealthNotes =>
	dogRecords(ports, {
		resource: 'health note',
		plural: 'health notes',
		max: HEALTH_NOTES_MAX,
		repository: ports.healthNotes,
		clean: cleanHealthNote,
		changes: ({ date, text }) => ({ date, text })
	});
