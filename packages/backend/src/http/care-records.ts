// /api/v1/contacts, and each dog's weights and health notes (architecture D51, FR-15). Someone
// with no household gets a 404, as if they'd asked for another household's record (§4.4).
import {
	CreateContact,
	CreateHealthNote,
	CreateWeight,
	UpdateContact,
	UpdateHealthNote,
	UpdateWeight,
	type Contact as ContactDto,
	type Contacts as ContactsDto,
	type HealthNote as HealthNoteDto,
	type HealthNotes as HealthNotesDto,
	type Weight as WeightDto,
	type Weights as WeightsDto
} from '@toe-beans/contracts';
import type { z } from 'zod';
import type { MemberContext, Viewer } from '../application/auth/auth.js';
import type { AppError } from '../application/errors.js';
import type { ContactView, Contacts } from '../application/care/contacts.js';
import type {
	DogRecords,
	HealthNotes,
	RecordView,
	Weights
} from '../application/care/dog-records.js';
import type { DogRecordBase, HealthNote, WeightEntry } from '../domain/care-record.js';
import type { Result } from '../domain/result.js';
import { etag, versionFromIfMatch } from './etag.js';
import { isMember, noHousehold } from './member.js';
import { errorResponse, json, noContent, respond, type HttpResponse } from './response.js';
import { parseInput } from './validation.js';

export interface ResourceHttp {
	get(viewer: Viewer, input: { id: string }): Promise<HttpResponse>;
	update(
		viewer: Viewer,
		input: { id: string; ifMatch: string | null; body: unknown }
	): Promise<HttpResponse>;
	remove(viewer: Viewer, input: { id: string; ifMatch: string | null }): Promise<HttpResponse>;
}

export interface ContactsHttp extends ResourceHttp {
	list(viewer: Viewer): Promise<HttpResponse>;
	create(viewer: Viewer, input: { body: unknown }): Promise<HttpResponse>;
}

/** A dog's records: listed and added under the dog, changed by their own ID. */
export interface DogRecordsHttp extends ResourceHttp {
	list(viewer: Viewer, input: { dogId: string }): Promise<HttpResponse>;
	create(viewer: Viewer, input: { dogId: string; body: unknown }): Promise<HttpResponse>;
}

export const contactDto = ({ contact, updatedByName }: ContactView): ContactDto => ({
	id: contact.id,
	kind: contact.kind,
	name: contact.name,
	...(contact.phone && { phone: contact.phone }),
	...(contact.email && { email: contact.email }),
	...(contact.address && { address: contact.address }),
	...(contact.notes && { notes: contact.notes }),
	updatedAt: contact.updatedAt.toISOString(),
	updatedBy: updatedByName,
	etag: etag(contact.version)
});

const recordFields = ({ record, recordedByName, updatedByName }: RecordView<DogRecordBase>) => ({
	id: record.id,
	dogId: record.dogId,
	date: record.date,
	recordedBy: recordedByName,
	updatedBy: updatedByName,
	updatedAt: record.updatedAt.toISOString(),
	etag: etag(record.version)
});

export const weightDto = (view: RecordView<WeightEntry>): WeightDto => ({
	...recordFields(view),
	kg: view.record.grams / 1000,
	...(view.record.note && { note: view.record.note })
});

export const healthNoteDto = (view: RecordView<HealthNote>): HealthNoteDto => ({
	...recordFields(view),
	text: view.record.text
});

type Outcome<T> = Promise<Result<T, AppError>>;

/** What `resourceHttp` needs of a use case: read one, change one against its version, delete one. */
interface Resource<V, U> {
	get(ctx: MemberContext, id: string): Outcome<V>;
	update(ctx: MemberContext, input: U): Outcome<V>;
	remove(ctx: MemberContext, input: { id: string; expectedVersion: number }): Outcome<void>;
}

/** get, update and remove, the same for every resource here. */
function resourceHttp<V, U, B>(
	service: Resource<V, U>,
	options: {
		update: z.ZodType<B>;
		dto: (view: V) => object;
		version: (view: V) => number;
		input: (id: string, expectedVersion: number, body: B) => U;
	}
) {
	const respondWith = (status: number) => (view: V) =>
		json(options.dto(view), status, { etag: etag(options.version(view)) });
	const resource: ResourceHttp = {
		async get(viewer, { id }) {
			if (!isMember(viewer)) return noHousehold();
			return respond(await service.get(viewer.member, id), respondWith(200));
		},
		async update(viewer, { id, ifMatch, body }) {
			if (!isMember(viewer)) return noHousehold();
			const parsed = parseInput(options.update, body);
			if (!parsed.ok) return errorResponse(parsed.error);
			const expected = versionFromIfMatch(ifMatch);
			if (!expected.ok) return errorResponse(expected.error);
			const updated = await service.update(
				viewer.member,
				options.input(id, expected.value, parsed.value)
			);
			return respond(updated, respondWith(200));
		},
		async remove(viewer, { id, ifMatch }) {
			if (!isMember(viewer)) return noHousehold();
			const expected = versionFromIfMatch(ifMatch);
			if (!expected.ok) return errorResponse(expected.error);
			const removed = await service.remove(viewer.member, {
				id,
				expectedVersion: expected.value
			});
			return respond(removed, () => noContent());
		}
	};
	return { respondWith, resource };
}

export function createContactsHttp(contacts: Contacts): ContactsHttp {
	const { respondWith, resource } = resourceHttp(contacts, {
		update: UpdateContact,
		dto: contactDto,
		version: (v: ContactView) => v.contact.version,
		input: (id, expectedVersion, details) => ({ id, expectedVersion, details })
	});
	return {
		...resource,
		async list(viewer) {
			if (!isMember(viewer)) return noHousehold();
			const all = await contacts.list(viewer.member);
			return json({ contacts: all.map(contactDto) } satisfies ContactsDto);
		},
		async create(viewer, { body }) {
			if (!isMember(viewer)) return noHousehold();
			const input = parseInput(CreateContact, body);
			if (!input.ok) return errorResponse(input.error);
			return respond(await contacts.create(viewer.member, input.value), respondWith(201));
		}
	};
}

function dogRecordsHttp<R extends DogRecordBase, In>(
	records: DogRecords<R, In>,
	{
		create: createSchema,
		update: updateSchema,
		dto,
		listBody
	}: {
		create: z.ZodType<In>;
		update: z.ZodType<In>;
		dto: (view: RecordView<R>) => object;
		listBody: (items: object[]) => object;
	}
): DogRecordsHttp {
	const { respondWith, resource } = resourceHttp(records, {
		update: updateSchema,
		dto,
		version: (v: RecordView<R>) => v.record.version,
		input: (id, expectedVersion, changes) => ({ id, expectedVersion, changes })
	});
	return {
		...resource,
		async list(viewer, { dogId }) {
			if (!isMember(viewer)) return noHousehold();
			const listed = await records.list(viewer.member, dogId);
			return respond(listed, (views) => json(listBody(views.map(dto))));
		},
		async create(viewer, { dogId, body }) {
			if (!isMember(viewer)) return noHousehold();
			const input = parseInput(createSchema, body);
			if (!input.ok) return errorResponse(input.error);
			return respond(await records.create(viewer.member, dogId, input.value), respondWith(201));
		}
	};
}

export const createWeightsHttp = (weights: Weights): DogRecordsHttp =>
	dogRecordsHttp(weights, {
		create: CreateWeight,
		update: UpdateWeight,
		dto: weightDto,
		listBody: (weights) => ({ weights: weights as WeightDto[] }) satisfies WeightsDto
	});

export const createHealthNotesHttp = (notes: HealthNotes): DogRecordsHttp =>
	dogRecordsHttp(notes, {
		create: CreateHealthNote,
		update: UpdateHealthNote,
		dto: healthNoteDto,
		listBody: (healthNotes) =>
			({ healthNotes: healthNotes as HealthNoteDto[] }) satisfies HealthNotesDto
	});
