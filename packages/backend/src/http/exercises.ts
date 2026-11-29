// /api/v1/exercises (architecture §3.8, §5.2, D49): the curated library and the household's own
// exercises, for members. Someone with no household gets a 404, as if they'd asked for another
// household's exercise (§4.4). Only own exercises can be written; a library ID isn't one, so it's
// not found.
import {
	CreateOwnExercise,
	UpdateOwnExercise,
	type Exercise as ExerciseDto,
	type Exercises as ExercisesDto,
	type ExerciseSummary,
	type OwnExercise as OwnExerciseDto,
	type OwnExerciseSummary
} from '@toe-beans/contracts';
import type { Viewer } from '../application/auth/auth.js';
import type {
	ExerciseUsage,
	Exercises,
	HouseholdExerciseView
} from '../application/exercises/exercises.js';
import type { Exercise } from '../domain/exercise.js';
import type { HouseholdExercise } from '../domain/household-exercise.js';
import { etag, versionFromIfMatch } from './etag.js';
import { isMember, noHousehold } from './member.js';
import { errorResponse, json, noContent, respond, type HttpResponse } from './response.js';
import { parseInput } from './validation.js';

export interface ExercisesHttp {
	list(viewer: Viewer): Promise<HttpResponse>;
	get(viewer: Viewer, input: { id: string }): Promise<HttpResponse>;
	create(viewer: Viewer, input: { body: unknown }): Promise<HttpResponse>;
	update(
		viewer: Viewer,
		input: { id: string; ifMatch: string | null; body: unknown }
	): Promise<HttpResponse>;
	remove(viewer: Viewer, input: { id: string; ifMatch: string | null }): Promise<HttpResponse>;
}

const summaryDto = (e: Exercise): ExerciseSummary => ({
	id: e.id,
	title: e.title,
	skillArea: e.skillArea,
	goal: e.goal,
	suggestedDurationMin: e.suggestedDurationMin,
	draft: !e.review
});

export const exerciseDto = (e: Exercise): ExerciseDto => ({
	...summaryDto(e),
	contentVersion: e.contentVersion,
	setup: e.setup,
	steps: [...e.steps],
	successCriteria: e.successCriteria,
	ifStruggling: e.ifStruggling,
	...(e.safetyNotes && { safetyNotes: e.safetyNotes }),
	sources: e.sources.map((s) => ({ ...s }))
});

const ownSummaryDto = (e: HouseholdExercise): OwnExerciseSummary => ({
	id: e.id,
	own: true,
	title: e.title,
	...(e.skillArea && { skillArea: e.skillArea }),
	...(e.notes && { notes: e.notes }),
	archived: e.archivedAt !== undefined,
	etag: etag(e.version)
});

export const ownExerciseDto = (
	{ exercise, createdByName, updatedByName }: HouseholdExerciseView,
	usage: ExerciseUsage
): OwnExerciseDto => ({
	...ownSummaryDto(exercise),
	createdBy: createdByName,
	createdAt: exercise.createdAt.toISOString(),
	updatedBy: updatedByName,
	updatedAt: exercise.updatedAt.toISOString(),
	usage: { ...usage }
});

/** A write's answer. Nothing refers to a new exercise; an edited one's usage is read again. */
const ownResponse =
	(status: number, usage: ExerciseUsage) =>
	(view: HouseholdExerciseView): HttpResponse =>
		json(ownExerciseDto(view, usage), status, { etag: etag(view.exercise.version) });

const unused: ExerciseUsage = { logs: 0, planned: 0, used: false };

export function createExercisesHttp(exercises: Exercises): ExercisesHttp {
	return {
		async list(viewer) {
			if (!isMember(viewer)) return noHousehold();
			const { library, own } = await exercises.list(viewer.member);
			return json({
				exercises: library.map(summaryDto),
				own: own.map((v) => ownSummaryDto(v.exercise))
			} satisfies ExercisesDto);
		},

		async get(viewer, { id }) {
			if (!isMember(viewer)) return noHousehold();
			return respond(await exercises.get(viewer.member, id), (detail) =>
				detail.source === 'library'
					? json(exerciseDto(detail.exercise))
					: json(ownExerciseDto(detail.view, detail.usage), 200, {
							etag: etag(detail.view.exercise.version)
						})
			);
		},

		async create(viewer, { body }) {
			if (!isMember(viewer)) return noHousehold();
			const input = parseInput(CreateOwnExercise, body);
			if (!input.ok) return errorResponse(input.error);
			return respond(await exercises.create(viewer.member, input.value), ownResponse(201, unused));
		},

		async update(viewer, { id, ifMatch, body }) {
			if (!isMember(viewer)) return noHousehold();
			const input = parseInput(UpdateOwnExercise, body);
			if (!input.ok) return errorResponse(input.error);
			const version = versionFromIfMatch(ifMatch);
			if (!version.ok) return errorResponse(version.error);
			const { archived, ...details } = input.value;
			const updated = await exercises.update(viewer.member, {
				id,
				expectedVersion: version.value,
				details,
				archived
			});
			if (!updated.ok) return errorResponse(updated.error);
			const usage = await exercises.usage(viewer.member, updated.value.exercise.id);
			return ownResponse(200, usage)(updated.value);
		},

		async remove(viewer, { id, ifMatch }) {
			if (!isMember(viewer)) return noHousehold();
			const version = versionFromIfMatch(ifMatch);
			if (!version.ok) return errorResponse(version.error);
			const removed = await exercises.remove(viewer.member, { id, expectedVersion: version.value });
			return respond(removed, () => noContent());
		}
	};
}
