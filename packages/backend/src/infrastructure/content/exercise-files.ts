// Reads the exercise library from `content/exercises/*.yaml` (architecture §3.8): one file per
// exercise, named after its id. The file format is checked here; what may ship is the domain's
// `libraryProblems`, enforced by the content test in CI and by `loadExerciseLibrary` in prod.
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import type { CareCheckpoints, ExerciseLibrary, Logger } from '../../application/ports/index.js';
import { CARE_CATEGORIES } from '../../domain/care-task.js';
import {
	libraryProblems,
	SKILL_AREAS,
	sortExercises,
	type Exercise,
	type ExercisePlan
} from '../../domain/exercise.js';
import { checkpointProblems, type CareCheckpoint } from '../../domain/starter-plan.js';

const text = z
	.string()
	.trim()
	.min(1)
	.max(4000)
	// Paragraphs are separated by a blank line. Within one, a line break is only how the YAML
	// was wrapped (a `|` block keeps it), so it becomes a space.
	.transform((s) =>
		s
			.split(/\n\s*\n/)
			.map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
			.join('\n\n')
	);

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'must be a kebab-case slug');
const weeks = z.int().min(0).max(1040);
const reviewer = z.string().trim().min(1).max(100);
const sources = z
	.array(
		z.strictObject({
			title: z.string().trim().min(1).max(200),
			url: z.url({ protocol: /^https$/ }),
			kind: z.enum(['article', 'video'])
		})
	)
	.min(1);
const reviewedTogether = {
	check: (e: { reviewedBy?: string | undefined; reviewedAt?: string | undefined }) =>
		(e.reviewedBy === undefined) === (e.reviewedAt === undefined),
	message: { message: 'set reviewedBy and reviewedAt together', path: ['reviewedAt'] }
};
const reviewOf = ({ reviewedBy, reviewedAt }: { reviewedBy?: string; reviewedAt?: string }) =>
	reviewedBy && reviewedAt ? { review: { by: reviewedBy, at: reviewedAt } } : {};

/** The exercise's place in the starter plan (D54), reviewed on its own. */
const PlanTags = z
	.strictObject({
		fromWeeks: weeks,
		after: z.array(slug).default([]),
		early: z.boolean().default(false),
		why: text.pipe(z.string().max(300)),
		reviewedBy: reviewer.optional(),
		reviewedAt: z.iso.date().optional()
	})
	.refine(reviewedTogether.check, reviewedTogether.message);

const ExerciseFile = z
	.strictObject({
		id: slug,
		contentVersion: z.int().min(1),
		title: z.string().trim().min(1).max(80),
		skillArea: z.enum(SKILL_AREAS),
		goal: text,
		setup: text,
		steps: z.array(text).min(1).max(15),
		suggestedDurationMin: z.int().min(1).max(60),
		successCriteria: text,
		ifStruggling: text,
		safetyNotes: text.optional(),
		sources,
		reviewedBy: reviewer.optional(),
		reviewedAt: z.iso.date().optional(),
		reviewedTerms: z.array(z.string()).default([]),
		plan: PlanTags.optional()
	})
	.refine(reviewedTogether.check, reviewedTogether.message);

/** A care prompt (D54): what to ask the vet about, at an age, never with a date. */
const CheckpointFile = z
	.strictObject({
		id: slug,
		title: z.string().trim().min(1).max(80),
		category: z.enum(CARE_CATEGORIES),
		fromWeeks: weeks,
		untilWeeks: weeks.optional(),
		text: text.pipe(z.string().max(500)),
		sources,
		reviewedBy: reviewer.optional(),
		reviewedAt: z.iso.date().optional()
	})
	.refine(reviewedTogether.check, reviewedTogether.message);

/** A file that isn't a valid exercise. Lists every problem, so one run shows them all. */
export class ExerciseFileError extends Error {
	override name = 'ExerciseFileError';
	constructor(readonly problems: string[]) {
		super(`The exercise library has problems:\n- ${problems.join('\n- ')}`);
	}
}

/** Every exercise in `directory`, in library order. Throws ExerciseFileError on any bad file. */
export async function readExerciseFiles(directory: string): Promise<Exercise[]> {
	const files = (await readdir(directory)).filter((f) => f.endsWith('.yaml')).sort();
	const problems: string[] = [];
	const exercises: Exercise[] = [];
	for (const file of files) {
		let raw: unknown;
		try {
			raw = parse(await readFile(join(directory, file), 'utf8'));
		} catch (error) {
			problems.push(`${file}: not valid YAML (${(error as Error).message.split('\n')[0]})`);
			continue;
		}
		const parsed = ExerciseFile.safeParse(raw);
		if (!parsed.success) {
			for (const issue of parsed.error.issues) {
				problems.push(`${file}: ${issue.path.join('.') || '(file)'}: ${issue.message}`);
			}
			continue;
		}
		const { reviewedBy, reviewedAt, safetyNotes, plan, ...e } = parsed.data;
		if (`${e.id}.yaml` !== file) problems.push(`${file}: id "${e.id}" must match the file name`);
		exercises.push({
			...e,
			...(safetyNotes && { safetyNotes }),
			...reviewOf({ reviewedBy, reviewedAt }),
			...(plan && { plan: planOf(plan) })
		});
	}
	if (problems.length > 0) throw new ExerciseFileError(problems);
	return sortExercises(exercises);
}

function planOf({ reviewedBy, reviewedAt, ...tags }: z.infer<typeof PlanTags>): ExercisePlan {
	return { ...tags, ...reviewOf({ reviewedBy, reviewedAt }) };
}

/** Every care prompt in `directory`, in file name order. Throws ExerciseFileError on any bad file. */
export async function readCheckpointFiles(directory: string): Promise<CareCheckpoint[]> {
	const files = (await readdir(directory)).filter((f) => f.endsWith('.yaml')).sort();
	const problems: string[] = [];
	const checkpoints: CareCheckpoint[] = [];
	for (const file of files) {
		let raw: unknown;
		try {
			raw = parse(await readFile(join(directory, file), 'utf8'));
		} catch (error) {
			problems.push(`${file}: not valid YAML (${(error as Error).message.split('\n')[0]})`);
			continue;
		}
		const parsed = CheckpointFile.safeParse(raw);
		if (!parsed.success) {
			for (const issue of parsed.error.issues) {
				problems.push(`${file}: ${issue.path.join('.') || '(file)'}: ${issue.message}`);
			}
			continue;
		}
		const { reviewedBy, reviewedAt, untilWeeks, ...c } = parsed.data;
		if (`${c.id}.yaml` !== file) problems.push(`${file}: id "${c.id}" must match the file name`);
		checkpoints.push({
			...c,
			...(untilWeeks !== undefined && { untilWeeks }),
			...reviewOf({ reviewedBy, reviewedAt })
		});
	}
	problems.push(...checkpointProblems(checkpoints));
	if (problems.length > 0) throw new ExerciseFileError(problems);
	return checkpoints;
}

/** `content/checkpoints`, beside the exercises' directory. */
export const checkpointDirectory = (exerciseDirectory: string) =>
	join(dirname(resolve(exerciseDirectory)), 'checkpoints');

/**
 * The nearest `content/exercises` at or above `start`: the image's /app, or the repo root from
 * apps/web when running `pnpm dev` and the e2e build.
 */
export function findContentDirectory(start = process.cwd()): string {
	for (let dir = resolve(start); ; dir = dirname(dir)) {
		const candidate = join(dir, 'content', 'exercises');
		if (existsSync(candidate)) return candidate;
		if (dirname(dir) === dir) {
			throw new Error(`No content/exercises directory at or above ${start}; set CONTENT_DIR`);
		}
	}
}

export interface CatalogueOptions {
	/** In prod, anything `libraryProblems` reports stops the start; locally it's a warning, so drafts can be read in the app while they're reviewed. */
	strict: boolean;
	logger: Logger;
}

/** Loads the library once (a disposable in-memory cache, NFR-08). */
export async function loadExerciseLibrary(
	directory: string,
	{ strict, logger }: CatalogueOptions
): Promise<ExerciseLibrary> {
	const exercises = await readExerciseFiles(directory);
	const problems = libraryProblems(exercises);
	if (problems.length > 0) {
		if (strict) throw new ExerciseFileError(problems);
		for (const problem of problems) logger.warn('exercise library', { problem });
	}
	for (const id of unreviewedPlans(exercises)) {
		logger.warn('starter plan', { problem: `${id}: plan tags not reviewed yet` });
	}
	// An unreviewed place in the starter plan is only suggested off prod (D54).
	const shipped = strict ? exercises.map(withoutDraftPlan) : exercises;
	const byId = new Map(shipped.map((e) => [e.id, e]));
	return { all: () => shipped, get: (id) => byId.get(id) };
}

function withoutDraftPlan(e: Exercise): Exercise {
	if (!e.plan || e.plan.review) return e;
	const rest = { ...e };
	delete rest.plan;
	return rest;
}

/**
 * Loads the care prompts once. Unreviewed ones, and unreviewed places in the plan, are logged; in
 * prod they're left out rather than stopping the start (D54), so the plan can ship ahead of its
 * review and suggest only what someone has checked.
 */
export async function loadCheckpoints(
	exerciseDirectory: string,
	{ strict, logger }: CatalogueOptions
): Promise<CareCheckpoints> {
	const directory = checkpointDirectory(exerciseDirectory);
	const checkpoints = existsSync(directory) ? await readCheckpointFiles(directory) : [];
	for (const c of checkpoints) {
		if (!c.review)
			logger.warn('starter plan', { problem: `${c.id}: care prompt not reviewed yet` });
	}
	const shipped = strict ? checkpoints.filter((c) => c.review) : checkpoints;
	return { all: () => shipped };
}

/** The exercises whose place in the starter plan nobody has reviewed yet. */
export const unreviewedPlans = (exercises: readonly Exercise[]): string[] =>
	exercises.filter((e) => e.plan && !e.plan.review).map((e) => e.id);
