// The ports use cases depend on. Infrastructure implements them; composition.ts wires them in.
import type { IdGenerator } from '../../domain/id.js';
import type {
	PendingSignInRepository,
	SessionRepository,
	UserRepository
} from './auth-repositories.js';
import type { BehaviourEventRepository } from './behaviour-event-repository.js';
import type {
	ContactRepository,
	HealthNoteRepository,
	WeightRepository
} from './care-record-repositories.js';
import type { CareTaskRepository } from './care-task-repository.js';
import type { Clock } from './clock.js';
import type { CueRepository } from './cue-repository.js';
import type { DogRepository, PhotoProcessor, PhotoStore } from './dog-ports.js';
import type { EmailSender } from './email-sender.js';
import type { ErrorRelay, ErrorReporter } from './error-reporter.js';
import type { CareCheckpoints, ExerciseLibrary } from './exercise-library.js';
import type { GoalRepository } from './goal-repository.js';
import type { SuggestionDismissalRepository } from './suggestion-dismissal-repository.js';
import type { HouseholdExerciseRepository } from './household-exercise-repository.js';
import type {
	HouseholdData,
	HouseholdRepository,
	InvitationRepository
} from './household-repositories.js';
import type { HouseholdRecords, ZipWriter } from './household-export.js';
import type { IdentityAccounts } from './identity-accounts.js';
import type { IdentityProvider } from './identity-provider.js';
import type { Logger } from './logger.js';
import type { PlannedSessionRepository, TrainingPlanRepository } from './planner-repositories.js';
import type { RateLimiter } from './rate-limiter.js';
import type {
	PushDeviceRepository,
	PushSender,
	ReminderPreferenceRepository,
	ReminderRepository
} from './reminder-ports.js';
import type { Readiness } from './readiness.js';
import type { SessionLogRepository } from './session-log-repository.js';
import type { UnitOfWork } from './unit-of-work.js';

export type {
	PendingSignIn,
	PendingSignInRepository,
	Session,
	SessionRepository,
	SignInProfile,
	UserRepository
} from './auth-repositories.js';
export type {
	BehaviourEventChanges,
	BehaviourEventRepository,
	NewBehaviourEvent
} from './behaviour-event-repository.js';
export type { GoalRepository, NewGoal } from './goal-repository.js';
export type {
	ContactChanges,
	ContactRepository,
	DogRecordRepository,
	HealthNoteRepository,
	NewContact,
	WeightRepository
} from './care-record-repositories.js';
export type {
	CareTaskChanges,
	CareTaskRepository,
	CareTimelineQuery,
	ClosedCareCursor,
	ClosedCareQuery,
	NewCareTask
} from './care-task-repository.js';
export type { Clock } from './clock.js';
export type { CueChanges, CueRepository, NewCue } from './cue-repository.js';
export type {
	DogChanges,
	DogRepository,
	NewDog,
	PhotoProcessor,
	PhotoStore,
	ProcessedPhoto,
	StoredPhoto
} from './dog-ports.js';
export type { EmailFailure, EmailMessage, EmailSender } from './email-sender.js';
export type { ErrorRelay, ErrorRelayOutcome, ErrorReporter } from './error-reporter.js';
export type { CareCheckpoints, ExerciseLibrary } from './exercise-library.js';
export type { SuggestionDismissalRepository } from './suggestion-dismissal-repository.js';
export type {
	HouseholdExerciseChanges,
	HouseholdExerciseRepository,
	NewHouseholdExercise
} from './household-exercise-repository.js';
export type {
	HouseholdData,
	HouseholdRepository,
	InvitationRepository,
	NewInvitation
} from './household-repositories.js';
export type {
	HouseholdRecords,
	HouseholdRecordSet,
	ZipEntry,
	ZipWriter
} from './household-export.js';
export type { IdentityAccounts } from './identity-accounts.js';
export type { IdGenerator } from '../../domain/id.js';
export type {
	IdentityClaims,
	IdentityFailure,
	IdentityProvider,
	SignInChecks
} from './identity-provider.js';
export type { LogFields, Logger } from './logger.js';
export type {
	NewPlannedSession,
	NewTrainingPlan,
	PlannedSessionChanges,
	PlannedSessionRepository,
	TrainingPlanChanges,
	TrainingPlanRepository
} from './planner-repositories.js';
export type { RateLimitDecision, RateLimiter } from './rate-limiter.js';
export type {
	NewPushDevice,
	NewReminder,
	PushDeviceRepository,
	PushOptions,
	PushOutcome,
	PushSender,
	ReminderOutcome,
	ReminderPreferenceRepository,
	ReminderRepository
} from './reminder-ports.js';
export type { Readiness } from './readiness.js';
export type {
	NewSessionLog,
	SessionLogChanges,
	SessionLogRepository
} from './session-log-repository.js';
export type { ListOrder, TimelineCursor, TimelineQuery } from './timeline.js';
export type { UnitOfWork } from './unit-of-work.js';

export interface Ports {
	clock: Clock;
	ids: IdGenerator;
	uow: UnitOfWork;
	logger: Logger;
	errors: ErrorReporter;
	/** The browser's error reports, sent on from the server (architecture D41). */
	errorRelay: ErrorRelay;
	/** Browser error reports, per client address (architecture D41). */
	errorReportRateLimit: RateLimiter;
	readiness: Readiness;
	identity: IdentityProvider;
	/** Deleting the person's accounts at the provider, with their own (S16.5). */
	identityAccounts: IdentityAccounts;
	users: UserRepository;
	sessions: SessionRepository;
	pendingSignIns: PendingSignInRepository;
	/** Sign-in and its callback, per client address (architecture §7). */
	authRateLimit: RateLimiter;
	households: HouseholdRepository;
	/** Deleting a household's records, whatever collection they're in (D38). */
	householdData: HouseholdData;
	invitations: InvitationRepository;
	/** Everything a household holds, read at once for its export (D46). */
	householdRecords: HouseholdRecords;
	/** The export's ZIP (D46). */
	zip: ZipWriter;
	/** Exports, per person (D46): each reads the whole household and streams its photos. */
	exportRateLimit: RateLimiter;
	email: EmailSender;
	/** Looking at or accepting an invitation, per client address (architecture §7). */
	inviteRateLimit: RateLimiter;
	/** API writes, per signed-in person (architecture D32). */
	writeRateLimit: RateLimiter;
	/** Dog photo uploads, per person (architecture D32). */
	photoRateLimit: RateLimiter;
	dogs: DogRepository;
	photos: PhotoStore;
	photoProcessor: PhotoProcessor;
	/** The curated library from `content/exercises/` (architecture §3.8). */
	exercises: ExerciseLibrary;
	/** A household's own exercises (D49), read with the library through `exerciseCatalogue`. */
	householdExercises: HouseholdExerciseRepository;
	/** The shared cue dictionary (FR-04). */
	cues: CueRepository;
	/** Recurring series of planned sessions (FR-05). */
	plans: TrainingPlanRepository;
	/** Planned sessions, one-off or from a series (FR-05). */
	plannedSessions: PlannedSessionRepository;
	/** Practised sessions, planned or not (FR-07). */
	sessionLogs: SessionLogRepository;
	/** Each dog's training goals (FR-11, D52). */
	goals: GoalRepository;
	/** The starter plan's care prompts (FR-13, D54). */
	checkpoints: CareCheckpoints;
	/** Starter plan suggestions dismissed for each dog (FR-13, D54). */
	suggestionDismissals: SuggestionDismissalRepository;
	/** Notable moments with a dog, outside training (FR-08). */
	behaviourEvents: BehaviourEventRepository;
	/** Dog-specific care tasks: vaccinations, vet visits and the like (FR-10). */
	careTasks: CareTaskRepository;
	/** The household's vets and other contacts (FR-15, D51). */
	contacts: ContactRepository;
	/** Each dog's weight entries (FR-15). */
	weights: WeightRepository;
	/** Each dog's dated health notes (FR-15). */
	healthNotes: HealthNoteRepository;
	/** Browsers people turned reminders on in (FR-12). */
	pushDevices: PushDeviceRepository;
	/** What each person wants reminding of. */
	reminderPreferences: ReminderPreferenceRepository;
	/** The send ledger: one entry per reminder per person (D27). */
	reminders: ReminderRepository;
	/** Web Push (VAPID). */
	push: PushSender;
}
