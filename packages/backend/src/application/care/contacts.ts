// The household's contacts (architecture §5.2, D51, FR-15): its vet, groomer, daycare, boarding
// kennel, walker and anyone else who looks after its dogs, kept once for every dog. Any member
// adds, changes or deletes one; every write carries the version it was based on, so a change made
// elsewhere is never silently overwritten (NFR-13).
import {
	CONTACT_KINDS,
	CONTACTS_MAX,
	cleanContactDetails,
	type Contact,
	type ContactDetailsInput
} from '../../domain/contact.js';
import { validationError } from '../../domain/errors.js';
import { isId } from '../../domain/id.js';
import { err, ok, type Result } from '../../domain/result.js';
import type { MemberContext } from '../auth/auth.js';
import type { NotFoundError, StaleVersionError, ValidationError } from '../errors.js';
import { notFound } from '../errors.js';
import { namesOf } from '../names.js';
import type { Ports } from '../ports/index.js';

/** A contact with the name of whoever saved it last. */
export interface ContactView {
	contact: Contact;
	updatedByName: string;
}

export type Contacts = ReturnType<typeof createContacts>;

const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** By kind (vets first, other last), each kind by name. */
const byKindThenName = (a: Contact, b: Contact) =>
	CONTACT_KINDS.indexOf(a.kind) - CONTACT_KINDS.indexOf(b.kind) || collator.compare(a.name, b.name);

export function createContacts({
	contacts,
	users,
	ids,
	logger
}: Pick<Ports, 'contacts' | 'users' | 'ids' | 'logger'>) {
	const log = logger.child({ component: 'contacts' });

	const find = async (ctx: MemberContext, id: string) =>
		isId(id) ? contacts.findById(ctx.householdId, id) : null;

	async function views(list: Contact[]): Promise<ContactView[]> {
		const name = await namesOf(
			users,
			list.map((c) => c.updatedBy)
		);
		return list.map((contact) => ({ contact, updatedByName: name(contact.updatedBy) }));
	}
	const view = async (contact: Contact) => (await views([contact]))[0]!;

	return {
		async list(ctx: MemberContext): Promise<ContactView[]> {
			return views((await contacts.list(ctx.householdId)).sort(byKindThenName));
		},

		async get(ctx: MemberContext, id: string): Promise<Result<ContactView, NotFoundError>> {
			const contact = await find(ctx, id);
			return contact ? ok(await view(contact)) : err(notFound('contact'));
		},

		async create(
			ctx: MemberContext,
			input: ContactDetailsInput
		): Promise<Result<ContactView, ValidationError>> {
			const details = cleanContactDetails(input);
			if (!details.ok) return details;
			const all = await contacts.list(ctx.householdId);
			if (all.length >= CONTACTS_MAX) {
				return err(
					validationError(
						`A household can keep up to ${CONTACTS_MAX} contacts. Delete one to add another.`
					)
				);
			}
			const contact = await contacts.insert({
				id: ids.next(),
				householdId: ctx.householdId,
				updatedBy: ctx.userId,
				...details.value
			});
			log.info('contact added', { householdId: ctx.householdId, contactId: contact.id });
			return ok(await view(contact));
		},

		async update(
			ctx: MemberContext,
			input: { id: string; expectedVersion: number; details: ContactDetailsInput }
		): Promise<Result<ContactView, ValidationError | NotFoundError | StaleVersionError>> {
			const contact = await find(ctx, input.id);
			if (!contact) return err(notFound('contact'));
			const details = cleanContactDetails(input.details, contact);
			if (!details.ok) return details;
			const { kind, name, phone, email, address, notes } = details.value;
			// Each key is set even when undefined, which is what removes a cleared field.
			const updated = await contacts.update(ctx.householdId, contact.id, input.expectedVersion, {
				kind,
				name,
				phone,
				email,
				address,
				notes,
				updatedBy: ctx.userId
			});
			if (!updated.ok) return updated;
			log.info('contact changed', { householdId: ctx.householdId, contactId: contact.id });
			return ok(await view(updated.value));
		},

		async remove(
			ctx: MemberContext,
			input: { id: string; expectedVersion: number }
		): Promise<Result<void, NotFoundError | StaleVersionError>> {
			if (!isId(input.id)) return err(notFound('contact'));
			const removed = await contacts.delete(ctx.householdId, input.id, input.expectedVersion);
			if (removed.ok) {
				log.info('contact deleted', { householdId: ctx.householdId, contactId: input.id });
			}
			return removed;
		}
	};
}
