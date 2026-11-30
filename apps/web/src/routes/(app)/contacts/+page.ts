// The household's contacts (ui.md §4.5, D51), with each one's ETag in the list (§3.3).
import { Contacts } from '@toe-beans/contracts';
import { createApiClient } from '#lib/api-client/index.js';

export async function load({ fetch }) {
	const contacts = await createApiClient(fetch).get('/contacts', Contacts);
	return { contacts: contacts.ok ? contacts.data.contacts : null };
}
