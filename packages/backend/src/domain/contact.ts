// The household's contacts (architecture §5.2, D51, FR-15): its vet, groomer, daycare, boarding
// kennel, walker and anyone else who looks after its dogs, entered once for every dog. Any member
// adds, changes or deletes one.
import { validationError, type ValidationError } from './errors.js';
import type { Id } from './id.js';
import { cleanName, patchText } from './name.js';
import { err, ok, type Result } from './result.js';

/**
 * In the order contacts are listed: vets first, as the dog profile shows them; anyone else (a
 * puppy school, a sitter) is `other`.
 */
export const CONTACT_KINDS = ['vet', 'grooming', 'daycare', 'boarding', 'walker', 'other'] as const;
export type ContactKind = (typeof CONTACT_KINDS)[number];

export interface ContactDetails {
	kind: ContactKind;
	/** The practice or the person, e.g. "Paws Vet Clinic, Dr Naidoo". */
	name: string;
	phone?: string;
	email?: string;
	address?: string;
	/** Opening hours, an account number, who to ask for. */
	notes?: string;
}

export interface Contact extends ContactDetails {
	id: Id;
	householdId: Id;
	/** Who saved it last, for "Last edited by Sam". */
	updatedBy: Id;
	version: number;
	createdAt: Date;
	updatedAt: Date;
}

export const CONTACT_NAME_MAX = 80;
export const CONTACT_PHONE_MAX = 30;
export const CONTACT_EMAIL_MAX = 254;
export const CONTACT_ADDRESS_MAX = 300;
export const CONTACT_NOTES_MAX = 2000;
/** Far more than a household keeps; it keeps one household from filling the database. */
export const CONTACTS_MAX = 50;

/** What a person sends. In an update, a missing field stays as it was and null clears it. */
export interface ContactDetailsInput {
	kind?: string | undefined;
	name?: string | undefined;
	phone?: string | null | undefined;
	email?: string | null | undefined;
	address?: string | null | undefined;
	notes?: string | null | undefined;
}

const isKind = (value: unknown): value is ContactKind =>
	CONTACT_KINDS.includes(value as ContactKind);

/** Digits with the usual separators, and at least three digits: "+27 11 555 0123", "(011) 555-0123". */
const PHONE = /^\+?[\d\s().-]+$/;
/** The shape only: something@somewhere.tld, no spaces. Whether it reaches anyone is the household's. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** A phone number as `tel:` wants it: the digits, with a leading +. */
export const dialable = (phone: string): string => phone.replace(/[^\d+]/g, '');

/**
 * Applies `input` over `base` (nothing for a new contact, the contact being edited otherwise) and
 * checks the result. A new contact needs a kind and a name; everything else is optional.
 */
export function cleanContactDetails(
	input: ContactDetailsInput,
	base?: ContactDetails
): Result<ContactDetails, ValidationError> {
	const fields: Record<string, string[]> = {};
	const next: Partial<ContactDetails> = { ...base };

	if (input.kind !== undefined) {
		if (isKind(input.kind)) next.kind = input.kind;
		else fields.kind = ['Choose what kind of contact this is.'];
	} else if (!next.kind) fields.kind = ['Choose what kind of contact this is.'];

	if (input.name !== undefined || !next.name) {
		const name = cleanName(input.name ?? '', CONTACT_NAME_MAX);
		if (name) next.name = name;
		else fields.name = [`Enter a name of up to ${CONTACT_NAME_MAX} characters.`];
	}

	if (input.phone !== undefined) {
		const phone = input.phone === null ? '' : input.phone.trim().replace(/\s+/g, ' ');
		if (phone === '') delete next.phone;
		else if (
			phone.length > CONTACT_PHONE_MAX ||
			!PHONE.test(phone) ||
			dialable(phone).replace('+', '').length < 3
		) {
			fields.phone = ['Enter a phone number, such as 011 555 0123.'];
		} else next.phone = phone;
	}

	if (input.email !== undefined) {
		const email = input.email === null ? '' : input.email.trim();
		if (email === '') delete next.email;
		else if (email.length > CONTACT_EMAIL_MAX || !EMAIL.test(email)) {
			fields.email = ['Enter an email address, such as reception@example.com.'];
		} else next.email = email;
	}

	patchText(next, fields, 'address', input.address, CONTACT_ADDRESS_MAX);
	patchText(next, fields, 'notes', input.notes, CONTACT_NOTES_MAX);

	if (Object.keys(fields).length > 0 || !next.kind || !next.name) {
		return err(validationError('The contact is not valid.', fields));
	}
	return ok(next as ContactDetails);
}
