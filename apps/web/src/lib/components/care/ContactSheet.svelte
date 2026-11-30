<script lang="ts">
	// Adding or editing one of the household's contacts in a bottom sheet (ui.md §4.5, D51): what
	// kind (vet, grooming, daycare, boarding, walker, other), the name, and the phone, email, address and notes if
	// they like. Saving, conflicts and deleting are RecordSheet's.
	import { untrack } from 'svelte';
	import { Contact, ContactKind, limits } from '@toe-beans/contracts';
	import Icon from '#lib/components/icon/Icon.svelte';
	import RecordSheet from '#lib/components/form/RecordSheet.svelte';
	import TextField from '#lib/components/form/TextField.svelte';
	import { createApiClient } from '#lib/api-client/index.js';
	import { contactKindLabel } from '#lib/care/records.js';

	interface Props {
		open: boolean;
		contact?: Contact | null;
		/** The kind a new contact starts as: *Add your vet* starts as a vet. */
		kind?: ContactKind;
		onfinished: (message: string) => void | Promise<void>;
	}

	let { open = $bindable(), contact = null, kind = 'vet', onfinished }: Props = $props();

	const api = createApiClient((input, init) => fetch(input, init));
	const KINDS = ContactKind.options;
	const kindIcon = {
		vet: 'vet',
		grooming: 'grooming',
		daycare: 'daycare',
		boarding: 'boarding',
		walker: 'walk',
		other: 'contacts'
	} as const satisfies Record<ContactKind, string>;

	type Field = 'name' | 'phone' | 'email' | 'address' | 'notes';
	type Values = Record<Field, string> & { kind: ContactKind };
	const valuesOf = (c: Contact | null): Values => ({
		kind: c?.kind ?? untrack(() => kind),
		name: c?.name ?? '',
		phone: c?.phone ?? '',
		email: c?.email ?? '',
		address: c?.address ?? '',
		notes: c?.notes ?? ''
	});

	const initial = untrack(() => contact);
	let values = $state(valuesOf(initial));
	let errors = $state<Partial<Record<Field | 'kind', string>>>({});

	const trimmed = (v: Values) =>
		JSON.stringify(Object.fromEntries(Object.entries(v).map(([k, s]) => [k, s.trim()])));
	const optional = (v: string) => (v.trim() === '' ? null : v);
	const body = () => ({
		kind: values.kind,
		name: values.name,
		phone: optional(values.phone),
		email: optional(values.email),
		address: optional(values.address),
		notes: optional(values.notes)
	});
	const clear = (field: Field | 'kind') => () => (errors = { ...errors, [field]: undefined });

	const pill =
		'flex min-h-12 cursor-pointer items-center gap-2 rounded-full border px-4 font-bold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50';
</script>

<RecordSheet
	bind:open
	record={initial}
	title={initial ? 'Edit contact' : 'Add a contact'}
	description="Everyone in your household sees the same contacts, for all your dogs."
	submitLabel={initial ? 'Save contact' : 'Add contact'}
	noun="this contact"
	deleting={{
		title: `Delete “${values.name.trim() || initial?.name}”?`,
		description: 'It goes from your contacts for everyone in your household.',
		label: 'Delete this contact',
		action: 'Delete contact'
	}}
	changed={(base) => base === null || trimmed(values) !== trimmed(valuesOf(base))}
	check={() => {
		errors = values.name.trim() === '' ? { name: 'Enter a name, like the practice’s.' } : {};
		return Object.keys(errors).length === 0;
	}}
	save={(base) =>
		base
			? api.send('PATCH', `/contacts/${base.id}`, {
					body: body(),
					ifMatch: base.etag,
					schema: Contact
				})
			: api.send('POST', '/contacts', { body: body(), schema: Contact })}
	latest={(id) => api.get(`/contacts/${id}`, Contact)}
	remove={(base) => api.send('DELETE', `/contacts/${base.id}`, { ifMatch: base.etag })}
	load={(theirs) => {
		values = valuesOf(theirs);
		errors = {};
	}}
	showFieldErrors={(fields) => {
		const keys = ['kind', 'name', 'phone', 'email', 'address', 'notes'] as const;
		errors = Object.fromEntries(keys.map((k) => [k, fields[k]?.[0]]));
		return keys.some((k) => fields[k]);
	}}
	whoChanged={(theirs) => theirs.updatedBy}
	saved={(saved, edited) => (edited ? `Saved “${saved.name}”.` : `Added “${saved.name}”.`)}
	deleted={(base) => `Deleted “${base.name}”.`}
	{onfinished}
>
	<fieldset
		class="flex flex-col gap-2"
		aria-describedby={errors.kind ? 'contact-kind-error' : undefined}
	>
		<legend class="mb-2 font-bold">What kind</legend>
		<div class="flex flex-wrap gap-2">
			{#each KINDS as k (k)}
				<label
					class={[
						pill,
						values.kind === k
							? 'border-primary bg-primary text-primary-foreground'
							: 'border-border'
					]}
				>
					<input
						type="radio"
						name="contact-kind"
						value={k}
						class="sr-only"
						checked={values.kind === k}
						onchange={() => {
							values.kind = k;
							clear('kind')();
						}}
					/>
					<Icon name={kindIcon[k]} size={20} />
					{contactKindLabel[k]}
				</label>
			{/each}
		</div>
		{#if errors.kind}
			<p id="contact-kind-error" class="text-sm text-destructive">{errors.kind}</p>
		{/if}
	</fieldset>
	<TextField
		id="contact-name"
		label="Name"
		bind:value={values.name}
		error={errors.name}
		hint="The practice or the person, like “Paws Vet Clinic, Dr Naidoo”."
		max={limits.contactName}
		oninput={clear('name')}
	/>
	<TextField
		id="contact-phone"
		label="Phone"
		type="tel"
		inputmode="tel"
		autocomplete="off"
		optional
		bind:value={values.phone}
		error={errors.phone}
		max={limits.contactPhone}
		oninput={clear('phone')}
	/>
	<TextField
		id="contact-email"
		label="Email"
		type="email"
		inputmode="email"
		optional
		bind:value={values.email}
		error={errors.email}
		max={limits.contactEmail}
		oninput={clear('email')}
	/>
	<TextField
		id="contact-address"
		label="Address"
		multiline
		optional
		bind:value={values.address}
		error={errors.address}
		max={limits.contactAddress}
		oninput={clear('address')}
	/>
	<TextField
		id="contact-notes"
		label="Notes"
		multiline
		optional
		bind:value={values.notes}
		error={errors.notes}
		hint="Opening hours, an account number, who to ask for."
		max={limits.contactNotes}
		oninput={clear('notes')}
	/>
</RecordSheet>
