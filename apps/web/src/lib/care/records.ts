// Care records and contacts on the page (ui.md §4.5, D51): weights typed and shown in kg, how one
// compares with the one before, and a contact's kind in words.
import type { ContactKind } from '@toe-beans/contracts';

/**
 * Kilograms as typed: "12.4", "12,4" (the decimal comma South Africa writes), "12.4 kg". Null
 * when it isn't a number; the API checks the range.
 */
export function parseKg(text: string): number | null {
	const plain = text
		.trim()
		.replace(/\s*kg$/i, '')
		.replace(',', '.');
	if (!/^\d+(\.\d+)?$|^\.\d+$/.test(plain)) return null;
	return Number(plain);
}

/** "12.4 kg" in the device's locale, to two decimals at most. */
export const formatKg = (kg: number, locale?: string): string =>
	`${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(kg)} kg`;

/** A weight as the form shows it: "12.4", the device's decimal sign left to the person. */
export const kgText = (kg: number): string => String(kg);

/** "up 0.6 kg", "down 0.25 kg" or "no change", from the one before to this one. */
export function weightChange(kg: number, before: number, locale?: string): string {
	const grams = Math.round(kg * 1000) - Math.round(before * 1000);
	if (grams === 0) return 'no change';
	return `${grams > 0 ? 'up' : 'down'} ${formatKg(Math.abs(grams) / 1000, locale)}`;
}

export const contactKindLabel: Record<ContactKind, string> = {
	vet: 'Vet',
	grooming: 'Grooming',
	daycare: 'Daycare',
	boarding: 'Boarding',
	walker: 'Walker',
	other: 'Other'
};

/** A phone number as `tel:` wants it: the digits, with a leading +. */
export const telHref = (phone: string): string => `tel:${phone.replace(/[^\d+]/g, '')}`;

/**
 * A link that opens an address in a maps app. On Android, `geo:` hands it to whichever maps app
 * the phone uses (Google Maps, Waze, …), with the address as the search; elsewhere, where `geo:`
 * may do nothing, Google Maps' search URL, which needs no key and opens its app where there is one.
 * Nothing goes to a map service until the person taps it.
 */
export function mapsHref(address: string, android: boolean): string {
	const query = encodeURIComponent(
		address
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter(Boolean)
			.join(', ')
	);
	return android
		? `geo:0,0?q=${query}`
		: `https://www.google.com/maps/search/?api=1&query=${query}`;
}
