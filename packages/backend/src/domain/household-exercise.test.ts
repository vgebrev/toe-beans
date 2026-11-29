import { describe, expect, it } from 'vitest';
import type { Id } from './id.js';
import {
	cleanHouseholdExercise,
	duplicateTitle,
	EXERCISE_NOTES_MAX,
	EXERCISE_TITLE_MAX
} from './household-exercise.js';

describe('cleanHouseholdExercise', () => {
	it('needs just a name, tidied', () => {
		expect(cleanHouseholdExercise({ title: '  Stop at   the kerb ' })).toEqual({
			ok: true,
			value: { title: 'Stop at the kerb' }
		});
	});

	it('keeps a skill area and notes with their line breaks, and drops blank notes', () => {
		expect(
			cleanHouseholdExercise({
				title: 'Wait',
				skillArea: 'settling',
				notes: 'Sit first.\r\n\r\nThen wait. '
			})
		).toEqual({
			ok: true,
			value: { title: 'Wait', skillArea: 'settling', notes: 'Sit first.\n\nThen wait.' }
		});
		expect(cleanHouseholdExercise({ title: 'Wait', notes: '   ' })).toEqual({
			ok: true,
			value: { title: 'Wait' }
		});
	});

	it('refuses a blank or long name, an unknown skill area and long notes', () => {
		const result = cleanHouseholdExercise({
			title: 'x'.repeat(EXERCISE_TITLE_MAX + 1),
			skillArea: 'juggling',
			notes: 'x'.repeat(EXERCISE_NOTES_MAX + 1)
		});
		expect(result).toMatchObject({
			ok: false,
			error: {
				kind: 'validation',
				fields: { title: expect.any(Array), skillArea: expect.any(Array), notes: expect.any(Array) }
			}
		});
		expect(cleanHouseholdExercise({ title: ' ' })).toMatchObject({
			ok: false,
			error: { fields: { title: expect.any(Array) } }
		});
	});
});

describe('duplicateTitle', () => {
	const own = [{ id: 'a' as Id, title: 'Stop at the kerb' }];
	const library = [{ title: 'Recall basics' }];

	it('finds a name the household has, whatever its case and spacing', () => {
		expect(duplicateTitle('stop  at the KERB', own, library)).toEqual({
			title: ['Your household already has an exercise called “Stop at the kerb”.']
		});
	});

	it('finds a name the library has', () => {
		expect(duplicateTitle('Recall Basics', own, library)).toEqual({
			title: ['The library already has an exercise called “Recall basics”.']
		});
	});

	it('lets an exercise keep its own name', () => {
		expect(duplicateTitle('Stop at the kerb', own, library, 'a' as Id)).toBeNull();
		expect(duplicateTitle('Find it', own, library)).toBeNull();
	});
});
