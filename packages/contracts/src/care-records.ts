// Care records and contacts (architecture D51, FR-15): the household's contacts at
// /api/v1/contacts, and each dog's weights and health notes at /api/v1/dogs/:id/weights and
// /api/v1/dogs/:id/health-notes, changed at /api/v1/weights/:id and /api/v1/health-notes/:id.
import { z } from 'zod';

/** In the order contacts are listed; vets first, as the dog profile shows them. */
export const ContactKind = z.enum(['vet', 'grooming', 'daycare', 'boarding', 'walker', 'other']);
export type ContactKind = z.infer<typeof ContactKind>;

export const Contact = z.object({
	id: z.string(),
	kind: ContactKind,
	name: z.string(),
	phone: z.string().optional(),
	email: z.string().optional(),
	address: z.string().optional(),
	notes: z.string().optional(),
	updatedAt: z.iso.datetime(),
	/** The name of whoever saved it last. */
	updatedBy: z.string(),
	/** For If-Match. */
	etag: z.string()
});
export type Contact = z.infer<typeof Contact>;

/** By kind in ContactKind's order (vets first, other last), each kind in alphabetical order. */
export const Contacts = z.object({ contacts: z.array(Contact) });
export type Contacts = z.infer<typeof Contacts>;

/** Shape only; the backend tidies and checks the meaning. */
export const CreateContact = z.strictObject({
	kind: z.string().max(50),
	name: z.string().max(500),
	phone: z.string().max(500).nullish(),
	email: z.string().max(1_000).nullish(),
	address: z.string().max(5_000).nullish(),
	notes: z.string().max(10_000).nullish()
});
export type CreateContact = z.infer<typeof CreateContact>;

/** A field left out stays as it was; null clears an optional one. */
export const UpdateContact = CreateContact.partial();
export type UpdateContact = z.infer<typeof UpdateContact>;

const DogRecord = z.object({
	id: z.string(),
	dogId: z.string(),
	/** The day it's for, on the household's calendar. */
	date: z.iso.date(),
	/** Names: who recorded it, and who changed it last. */
	recordedBy: z.string(),
	updatedBy: z.string(),
	updatedAt: z.iso.datetime(),
	etag: z.string()
});

export const Weight = DogRecord.extend({
	/** Up to two decimals. */
	kg: z.number(),
	note: z.string().optional()
});
export type Weight = z.infer<typeof Weight>;

/** Newest first, by day. */
export const Weights = z.object({ weights: z.array(Weight) });
export type Weights = z.infer<typeof Weights>;

export const CreateWeight = z.strictObject({
	date: z.string().max(20),
	kg: z.number(),
	note: z.string().max(5_000).nullish()
});
export type CreateWeight = z.infer<typeof CreateWeight>;

export const UpdateWeight = CreateWeight.partial();
export type UpdateWeight = z.infer<typeof UpdateWeight>;

export const HealthNote = DogRecord.extend({ text: z.string() });
export type HealthNote = z.infer<typeof HealthNote>;

/** Newest first, by day. */
export const HealthNotes = z.object({ healthNotes: z.array(HealthNote) });
export type HealthNotes = z.infer<typeof HealthNotes>;

export const CreateHealthNote = z.strictObject({
	date: z.string().max(20),
	text: z.string().max(10_000)
});
export type CreateHealthNote = z.infer<typeof CreateHealthNote>;

export const UpdateHealthNote = CreateHealthNote.partial();
export type UpdateHealthNote = z.infer<typeof UpdateHealthNote>;
