// A dog's care records (architecture §5.2, D51, FR-15): its weight, entry by entry, and dated
// health notes, for what happened when ("Limping on the back left leg"). What stays true about
// the dog's health (allergies, medication, microchip) is the dog's own `healthInfo`. Both kinds
// belong to one dog and are dated by the household's calendar.
import type { PlainDate } from './calendar.js';
import { isPlainDate } from './calendar.js';
import { EARLIEST_DATE, latestToday } from './dog.js';
import { validationError, type ValidationError } from './errors.js';
import type { Id } from './id.js';
import { cleanText, patchText } from './name.js';
import { err, ok, type Result } from './result.js';

/** What every dog record carries besides its own details. */
export interface DogRecordBase {
	id: Id;
	householdId: Id;
	dogId: Id;
	/** The day it's for, on the household's calendar. */
	date: PlainDate;
	/** Who recorded it. */
	recordedBy: Id;
	/** Who changed it last. */
	updatedBy: Id;
	version: number;
	createdAt: Date;
	updatedAt: Date;
}

export interface WeightDetails {
	date: PlainDate;
	/** Whole grams, so 12.4 kg is 12 400 and never 12.399999. */
	grams: number;
	note?: string;
}

export interface WeightEntry extends DogRecordBase, WeightDetails {}

export interface HealthNoteDetails {
	date: PlainDate;
	text: string;
}

export interface HealthNote extends DogRecordBase, HealthNoteDetails {}

/** 50 g, a newborn toy breed, to 150 kg, past any dog. Entered in kg to two decimals. */
export const WEIGHT_MIN_GRAMS = 50;
export const WEIGHT_MAX_GRAMS = 150_000;
export const WEIGHT_NOTE_MAX = 200;
export const HEALTH_NOTE_MAX = 2000;
/** Per dog: years of weekly weigh-ins, and far more notes than a dog needs. */
export const WEIGHTS_MAX = 1000;
export const HEALTH_NOTES_MAX = 500;

/** A record's day: a date from 1990 to today (anywhere on Earth, as for a dog's dates). */
function dateProblem(date: string, now: Date): string | null {
	if (!isPlainDate(date)) return 'Choose the day.';
	if (date < EARLIEST_DATE) return 'Check the year.';
	if (date > latestToday(now)) return "Choose a day that's already here.";
	return null;
}

function patchDate(
	next: { date?: PlainDate },
	fields: Record<string, string[]>,
	given: string | undefined,
	now: Date
) {
	if (given === undefined) {
		if (!next.date) fields.date = ['Choose the day.'];
		return;
	}
	const problem = dateProblem(given, now);
	if (problem) fields.date = [problem];
	else next.date = given as PlainDate;
}

/** What a person sends for a weight. In an update, a missing field stays and null clears the note. */
export interface WeightInput {
	date?: string | undefined;
	kg?: number | undefined;
	note?: string | null | undefined;
}

/** Kilograms to two decimals, as grams; null when it isn't a weight a dog could be. */
export function gramsFrom(kg: number): number | null {
	if (!Number.isFinite(kg)) return null;
	const grams = Math.round(kg * 1000);
	// Two decimals at most: 12.345 kg is a typo, not a measurement.
	if (Math.abs(kg * 100 - Math.round(kg * 100)) > 1e-6) return null;
	return grams >= WEIGHT_MIN_GRAMS && grams <= WEIGHT_MAX_GRAMS ? grams : null;
}

export function cleanWeight(
	input: WeightInput,
	base: Partial<WeightDetails>,
	now: Date
): Result<WeightDetails, ValidationError> {
	const fields: Record<string, string[]> = {};
	const next: Partial<WeightDetails> = { ...base };
	patchDate(next, fields, input.date, now);
	if (input.kg !== undefined) {
		const grams = gramsFrom(input.kg);
		if (grams === null) fields.kg = ['Enter the weight in kg, such as 12.4.'];
		else next.grams = grams;
	} else if (next.grams === undefined) fields.kg = ['Enter the weight in kg, such as 12.4.'];
	patchText(next, fields, 'note', input.note, WEIGHT_NOTE_MAX);
	if (Object.keys(fields).length > 0) {
		return err(validationError('The weight is not valid.', fields));
	}
	return ok(next as WeightDetails);
}

/** What a person sends for a health note. In an update, a missing field stays as it was. */
export interface HealthNoteInput {
	date?: string | undefined;
	text?: string | undefined;
}

export function cleanHealthNote(
	input: HealthNoteInput,
	base: Partial<HealthNoteDetails>,
	now: Date
): Result<HealthNoteDetails, ValidationError> {
	const fields: Record<string, string[]> = {};
	const next: Partial<HealthNoteDetails> = { ...base };
	patchDate(next, fields, input.date, now);
	if (input.text !== undefined || next.text === undefined) {
		const text = cleanText(input.text ?? '', HEALTH_NOTE_MAX);
		if (text === undefined) fields.text = ['Say what happened or what the vet said.'];
		else if (text === null) fields.text = [`Keep this to ${HEALTH_NOTE_MAX} characters of text.`];
		else next.text = text;
	}
	if (Object.keys(fields).length > 0) {
		return err(validationError('The health note is not valid.', fields));
	}
	return ok(next as HealthNoteDetails);
}
