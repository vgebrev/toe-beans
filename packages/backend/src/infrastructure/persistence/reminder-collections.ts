// Mongo adapters for push devices, reminder preferences and the reminder ledger (architecture §6,
// D27). Devices and preferences belong to a person, not a household, so they don't build on
// HouseholdCollection: every method takes the user. The ledger is written by the worker, which
// works across households; people only reach their own entries, by user. Indexes, including the
// ledger's unique key and its 30-day TTL, are created by migration 0008; the devices' TTL on
// `staleAt` by 0016.
import type { Db } from 'mongodb';
import type {
	Clock,
	PushDeviceRepository,
	ReminderPreferenceRepository,
	ReminderRepository
} from '../../application/ports/index.js';
import type { Id } from '../../domain/id.js';
import {
	defaultPreference,
	DEVICE_STOPPED_MS,
	DEVICE_UNUSED_MS,
	type PushDevice,
	type Reminder,
	type ReminderPreference
} from '../../domain/reminders.js';
import { isDuplicateKey } from './mongo.js';
import { currentSession } from './unit-of-work.js';

export const PUSH_DEVICES = 'pushDevices';
export const REMINDER_PREFERENCES = 'reminderPreferences';
export const REMINDERS = 'reminders';

// 2 adds `lastSeenAt` and `staleAt` (D43); migration 0016 brings schema 1 documents up.
const DEVICE_SCHEMA = 2;
// 2 adds care reminders (D30), 3 quiet hours (D55); an older document reads with the defaults.
const PREFERENCE_SCHEMA = 3;
const REMINDER_SCHEMA = 1;

type DeviceDoc = Omit<PushDevice, 'id'> & { _id: Id; schemaVersion: number };
type LaterFields = 'care' | 'careLeadDays' | 'careTimeOfDay' | 'quiet' | 'quietFrom' | 'quietTo';
type PreferenceDoc = Omit<ReminderPreference, 'userId' | LaterFields> &
	Partial<Pick<ReminderPreference, LaterFields>> & {
		_id: Id;
		schemaVersion: number;
	};
type ReminderDoc = Omit<Reminder, 'id'> & { _id: Id; schemaVersion: number };

const toDevice = ({ _id, schemaVersion: _, ...rest }: DeviceDoc): PushDevice => ({
	id: _id,
	...rest
});
const after = (at: Date, ms: number) => new Date(at.getTime() + ms);
const toPreference = ({ _id, schemaVersion: _, ...rest }: PreferenceDoc): ReminderPreference => ({
	...defaultPreference(_id),
	...rest
});
const toReminder = ({ _id, schemaVersion: _, ...rest }: ReminderDoc): Reminder => ({
	id: _id,
	...rest
});

export function mongoPushDevices(db: Db, clock: Clock): PushDeviceRepository {
	const devices = db.collection<DeviceDoc>(PUSH_DEVICES);

	async function upsert({ id, endpoint, ...fields }: Parameters<PushDeviceRepository['save']>[0]) {
		const now = clock.now();
		const { userId, keys } = fields;
		// Someone else's device matches only with its keys; failing that, the insert hits the unique
		// endpoint and `save` says no.
		const sameBrowser = { 'keys.p256dh': keys.p256dh, 'keys.auth': keys.auth };
		const doc = await devices.findOneAndUpdate(
			{ endpoint, $or: [{ userId }, sameBrowser] },
			{
				$set: {
					...fields,
					failureCount: 0,
					lastSeenAt: now,
					staleAt: after(now, DEVICE_UNUSED_MS),
					updatedAt: now,
					schemaVersion: DEVICE_SCHEMA
				},
				$unset: { disabledAt: '', signedOutAt: '' },
				$setOnInsert: { _id: id, endpoint, createdAt: now }
			},
			{ upsert: true, returnDocument: 'after' }
		);
		return toDevice(doc!);
	}

	return {
		async save(device) {
			try {
				return await upsert(device);
			} catch (e) {
				if (!isDuplicateKey(e)) throw e;
			}
			// Two saves of a new endpoint at once: one inserted, so the other now updates it. Or the
			// endpoint is someone else's and the keys don't match: then it's refused again.
			try {
				return await upsert(device);
			} catch (e) {
				if (isDuplicateKey(e)) return null;
				throw e;
			}
		},
		async listForUser(userId) {
			return (await devices.find({ userId }).sort({ _id: -1 }).toArray()).map(toDevice);
		},
		async findForUser(userId, id) {
			const doc = await devices.findOne({ _id: id, userId });
			return doc && toDevice(doc);
		},
		async findByEndpoint(endpoint) {
			const doc = await devices.findOne({ endpoint });
			return doc && toDevice(doc);
		},
		async listLive(userIds) {
			if (userIds.length === 0) return [];
			const docs = await devices
				.find({
					userId: { $in: [...userIds] },
					disabledAt: { $exists: false },
					signedOutAt: { $exists: false }
				})
				.toArray();
			return docs.map(toDevice);
		},
		async remove(userId, id) {
			const { deletedCount } = await devices.deleteOne({ _id: id, userId });
			return deletedCount === 1;
		},
		async signOut(userId, endpoint, at) {
			const { matchedCount } = await devices.updateOne(
				{ endpoint, userId },
				{ $set: { signedOutAt: at, updatedAt: at } }
			);
			return matchedCount === 1;
		},
		async signOutAll(userId, at) {
			const { matchedCount } = await devices.updateMany(
				{ userId },
				{ $set: { signedOutAt: at, updatedAt: at } }
			);
			return matchedCount;
		},
		async removeAllForUser(userId) {
			const { deletedCount } = await devices.deleteMany({ userId }, { session: currentSession() });
			return deletedCount;
		},
		async recordSuccess(id, at) {
			await devices.updateOne(
				{ _id: id, disabledAt: { $exists: false } },
				{ $set: { lastSuccessAt: at, failureCount: 0, staleAt: after(at, DEVICE_UNUSED_MS) } }
			);
		},
		async recordFailure(id) {
			await devices.updateOne({ _id: id }, { $inc: { failureCount: 1 } });
		},
		async disable(id, at) {
			await devices.updateOne(
				{ _id: id },
				{ $set: { disabledAt: at, staleAt: after(at, DEVICE_STOPPED_MS), updatedAt: at } }
			);
		}
	};
}

export function mongoReminderPreferences(db: Db): ReminderPreferenceRepository {
	const prefs = db.collection<PreferenceDoc>(REMINDER_PREFERENCES);
	return {
		async find(userId) {
			const doc = await prefs.findOne({ _id: userId });
			return doc && toPreference(doc);
		},
		async findMany(userIds) {
			if (userIds.length === 0) return [];
			return (await prefs.find({ _id: { $in: [...userIds] } }).toArray()).map(toPreference);
		},
		async save({ userId, ...fields }) {
			const doc = await prefs.findOneAndReplace(
				{ _id: userId },
				{ ...fields, schemaVersion: PREFERENCE_SCHEMA },
				{ upsert: true, returnDocument: 'after' }
			);
			return toPreference(doc!);
		},
		async delete(userId) {
			await prefs.deleteOne({ _id: userId }, { session: currentSession() });
		}
	};
}

export function mongoReminders(db: Db, clock: Clock): ReminderRepository {
	const ledger = db.collection<ReminderDoc>(REMINDERS);
	const docOf = ({ id, ...fields }: Parameters<ReminderRepository['insert']>[0]): ReminderDoc => {
		const now = clock.now();
		return { _id: id, ...fields, createdAt: now, updatedAt: now, schemaVersion: REMINDER_SCHEMA };
	};
	return {
		async claimNew(reminder) {
			try {
				await ledger.insertOne(docOf(reminder));
				return true;
			} catch (e) {
				if (isDuplicateKey(e)) return false;
				throw e;
			}
		},
		async insert(reminder) {
			const doc = docOf(reminder);
			await ledger.insertOne(doc);
			return toReminder(doc);
		},
		async existingKeys(keys) {
			if (keys.length === 0) return new Set();
			const docs = await ledger
				.find({ key: { $in: [...keys] } }, { projection: { key: 1 } })
				.toArray();
			return new Set(docs.map((d) => d.key));
		},
		async claimNext(now, claim, lockedUntil) {
			const doc = await ledger.findOneAndUpdate(
				{
					$or: [
						{ status: 'pending', notBefore: { $lte: now } },
						{ status: 'sending', lockedUntil: { $lt: now } }
					]
				},
				{ $set: { status: 'sending', claim, lockedUntil, updatedAt: clock.now() } },
				{ sort: { dueAt: 1 }, returnDocument: 'after' }
			);
			return doc && toReminder(doc);
		},
		async settle(id, claim, outcome) {
			const { notBefore, ...rest } = outcome;
			const { matchedCount } = await ledger.updateOne(
				{ _id: id, claim, status: 'sending' },
				{
					$set: { ...rest, ...(notBefore && { notBefore }), updatedAt: clock.now() },
					$unset: { claim: '', lockedUntil: '', ...(!notBefore && { notBefore: '' }) }
				}
			);
			return matchedCount === 1;
		},
		async latestTest(userId) {
			const [doc] = await ledger
				.find({ userId, kind: 'test' })
				.sort({ _id: -1 })
				.limit(1)
				.toArray();
			return doc ? toReminder(doc) : null;
		},
		async markReceived(userId, id, at) {
			const { matchedCount } = await ledger.updateOne({ _id: id, userId }, [
				{ $set: { receivedAt: { $ifNull: ['$receivedAt', at] } } }
			]);
			return matchedCount === 1;
		},
		async deleteForUser(userId) {
			// On migration 0008's (userId, kind, _id) index.
			const { deletedCount } = await ledger.deleteMany({ userId }, { session: currentSession() });
			return deletedCount;
		}
	};
}
