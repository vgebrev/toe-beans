import { describe, expect, it } from 'vitest';
import { cleanContactDetails, dialable } from './contact.js';

describe('cleanContactDetails', () => {
	it('tidies a contact, leaving out blank optional fields', () => {
		expect(
			cleanContactDetails({
				kind: 'vet',
				name: '  Paws   Vet Clinic ',
				phone: ' +27 11  555 0123 ',
				email: ' reception@paws.example ',
				address: '1 Main Road\r\nRandburg',
				notes: '  '
			})
		).toEqual({
			ok: true,
			value: {
				kind: 'vet',
				name: 'Paws Vet Clinic',
				phone: '+27 11 555 0123',
				email: 'reception@paws.example',
				address: '1 Main Road\nRandburg'
			}
		});
	});

	it('needs a kind and a name', () => {
		expect(cleanContactDetails({})).toMatchObject({
			ok: false,
			error: { fields: { kind: [expect.any(String)], name: [expect.any(String)] } }
		});
		expect(cleanContactDetails({ kind: 'plumber', name: 'Sam' })).toMatchObject({
			ok: false,
			error: { fields: { kind: [expect.any(String)] } }
		});
	});

	it('refuses a phone number or email that is not one', () => {
		for (const phone of ['call me', '12', '+27 11 555 0123 ext. 4', '1'.repeat(31)]) {
			expect(cleanContactDetails({ kind: 'vet', name: 'V', phone })).toMatchObject({
				ok: false,
				error: { fields: { phone: [expect.any(String)] } }
			});
		}
		for (const email of ['reception', 'a@b', 'a b@c.d']) {
			expect(cleanContactDetails({ kind: 'vet', name: 'V', email })).toMatchObject({
				ok: false,
				error: { fields: { email: [expect.any(String)] } }
			});
		}
	});

	it('applies an edit over the contact: missing stays, null clears', () => {
		const base = {
			kind: 'vet' as const,
			name: 'Paws',
			phone: '011 555 0123',
			notes: 'Ask for Dr N'
		};
		expect(cleanContactDetails({ kind: 'walker', phone: null }, base)).toEqual({
			ok: true,
			value: { kind: 'walker', name: 'Paws', notes: 'Ask for Dr N' }
		});
	});
});

describe('dialable', () => {
	it('keeps the digits and a leading plus', () => {
		expect(dialable('+27 (11) 555-0123')).toBe('+27115550123');
	});
});
