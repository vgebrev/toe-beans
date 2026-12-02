// Training goals (architecture §5.2, D52, FR-11): one dog working on one exercise, at a stage the
// caregivers set and in a context they name ("in the kitchen, no distractions"). Outcomes never
// move the stage (FR-14). Every change is appended to the goal's history and nothing in it is
// edited, so moving on to a new context keeps where the dog was reliable before.
import { validationError, type ValidationError } from './errors.js';
import type { Id } from './id.js';
import { cleanName } from './name.js';
import { err, ok, type Result } from './result.js';

export const GOAL_STAGES = ['introduced', 'developing', 'reliable'] as const;
export type GoalStage = (typeof GOAL_STAGES)[number];

/** How a goal ends: reached where the household wanted, or put aside for now. */
export const GOAL_ENDINGS = ['achieved', 'set_aside'] as const;
export type GoalEnding = (typeof GOAL_ENDINGS)[number];

export const GOAL_EVENTS = ['started', 'changed', 'achieved', 'set_aside', 'reopened'] as const;
export type GoalEvent = (typeof GOAL_EVENTS)[number];

/** One line of a goal's history: what happened, who did it, and the stage and context then. */
export interface GoalEntry {
	at: Date;
	by: Id;
	event: GoalEvent;
	stage: GoalStage;
	context?: string;
}

export interface TrainingGoal {
	id: Id;
	householdId: Id;
	dogId: Id;
	/** The catalogue's ID (D49): a library slug or an own exercise's UUIDv7. */
	exerciseId: string;
	stage: GoalStage;
	/** Where, and with what going on. */
	context?: string;
	ended?: { as: GoalEnding; at: Date; by: Id };
	/** Oldest first; appended to, never edited. */
	history: GoalEntry[];
	createdBy: Id;
	updatedBy: Id;
	version: number;
	createdAt: Date;
	updatedAt: Date;
}

export const GOAL_CONTEXT_MAX = 120;
/** Per dog: more than the library and a household's own exercises could fill in practice. */
export const GOALS_MAX = 200;
/** Per goal: years of weekly changes. */
export const GOAL_HISTORY_MAX = 200;

export interface GoalStartInput {
	stage?: string | undefined;
	context?: string | null | undefined;
}

/** What a person sends to change a goal: a missing field stays as it was, null clears `context`. */
export interface GoalChangeInput extends GoalStartInput {
	/** `achieved` or `set_aside` ends the goal; null reopens an ended one. */
	ended?: string | null | undefined;
}

const isStage = (value: unknown): value is GoalStage => GOAL_STAGES.includes(value as GoalStage);
const isEnding = (value: unknown): value is GoalEnding =>
	GOAL_ENDINGS.includes(value as GoalEnding);

const invalid = (fields: Record<string, string[]>) =>
	err(validationError('The goal is not valid.', fields));

/** The context as stored: one line, or undefined when blank. Null when it isn't acceptable. */
function cleanContext(input: string | null): string | undefined | null {
	if (input === null || input.trim() === '') return undefined;
	return cleanName(input, GOAL_CONTEXT_MAX);
}

const CONTEXT_PROBLEM = `Keep this to one line of up to ${GOAL_CONTEXT_MAX} characters.`;

/** A new goal's stage (Introduced unless chosen) and context. */
export function cleanGoalStart(
	input: GoalStartInput
): Result<{ stage: GoalStage; context?: string }, ValidationError> {
	const fields: Record<string, string[]> = {};
	let stage: GoalStage = 'introduced';
	if (input.stage !== undefined) {
		if (isStage(input.stage)) stage = input.stage;
		else fields.stage = ['Choose how far along it is.'];
	}
	const context = cleanContext(input.context ?? null);
	if (context === null) fields.context = [CONTEXT_PROBLEM];
	if (Object.keys(fields).length > 0) return invalid(fields);
	return ok({ stage, ...(context && { context }) });
}

/** The first history entry of a new goal. */
export const startEntry = (
	start: { stage: GoalStage; context?: string },
	by: Id,
	at: Date
): GoalEntry => ({ at, by, event: 'started', ...start });

/** What a change writes: every key present, so an undefined one is removed. */
export interface GoalChanges {
	stage: GoalStage;
	context: string | undefined;
	ended: TrainingGoal['ended'] | undefined;
	history: GoalEntry[];
	updatedBy: Id;
}

/**
 * Applies `input` to `goal` and returns what to write, with its history entry appended, or null
 * when nothing would change. Ending and reopening are changes of their own: an ended goal is
 * reopened before its stage or context change, and only a reliable one is achieved.
 */
export function changeGoal(
	goal: TrainingGoal,
	input: GoalChangeInput,
	by: Id,
	at: Date
): Result<GoalChanges | null, ValidationError> {
	const fields: Record<string, string[]> = {};
	let stage = goal.stage;
	let context = goal.context;
	let ended = goal.ended;
	let event: GoalEvent | undefined;

	if (input.ended !== undefined) {
		if (input.stage !== undefined || input.context !== undefined) {
			return err(validationError('End or reopen a goal on its own, without other changes.'));
		}
		if (input.ended === null) {
			if (!goal.ended) return ok(null);
			ended = undefined;
			event = 'reopened';
		} else if (!isEnding(input.ended)) {
			fields.ended = ['Choose achieved or set aside.'];
		} else if (goal.ended) {
			if (goal.ended.as === input.ended) return ok(null);
			return err(validationError('This goal has ended. Work on it again first.'));
		} else if (input.ended === 'achieved' && goal.stage !== 'reliable') {
			fields.ended = ['A goal is achieved once it’s reliable.'];
		} else {
			ended = { as: input.ended, at, by };
			event = input.ended;
		}
	} else {
		if (input.stage !== undefined) {
			if (isStage(input.stage)) stage = input.stage;
			else fields.stage = ['Choose how far along it is.'];
		}
		if (input.context !== undefined) {
			const cleaned = cleanContext(input.context);
			if (cleaned === null) fields.context = [CONTEXT_PROBLEM];
			else context = cleaned;
		}
		if (Object.keys(fields).length === 0) {
			if (stage === goal.stage && context === goal.context) return ok(null);
			if (goal.ended) return err(validationError('This goal has ended. Work on it again first.'));
			event = 'changed';
		}
	}

	if (Object.keys(fields).length > 0 || !event) return invalid(fields);
	if (goal.history.length >= GOAL_HISTORY_MAX) {
		return err(
			validationError(`A goal keeps up to ${GOAL_HISTORY_MAX} changes, and this one has them all.`)
		);
	}
	const entry: GoalEntry = { at, by, event, stage, ...(context && { context }) };
	return ok({ stage, context, ended, history: [...goal.history, entry], updatedBy: by });
}
