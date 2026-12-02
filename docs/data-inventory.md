# Toe Beans — Data inventory

**Version:** 0.14 (draft)
**Date:** 1 December 2026
**Inputs:** `docs/requirements.md` v1.1, `docs/architecture.md` v1.70, `docs/runbooks/accounts.md`

**Changes in 0.1:** first draft for backlog S16.1. Lists the personal data Toe Beans holds, where it is, why, and how long it's kept, worked out from the code and the accounts inventory. It's the source for the privacy policy (S16.2) and for deletion (S16.5). §6 lists the open points those slices have to settle.

**Changes in 0.2:** S16.5 built (architecture D38), settling §6's points 1–4: deleting an account deletes the person's Auth0 users, devices, reminder settings, ledger entries, sessions and user; what they recorded in a shared household stays as from "a former member"; a household is deleted by its only member, with its only member's account, or 30 days after the last person left. §2's *Kept* column and §4's Auth0 row follow.

**Changes in 0.3:** the privacy contact (S16.2): mail to `privacy@toebeans.co.za` is forwarded by Cloudflare Email Routing to the owner's Gmail, and replies go out through Resend. §4 gains the row, and §6 point 9 settles how long that correspondence is kept: a year after it's answered.

**Changes in 0.4:** Auth0's login page (`auth.toebeans.co.za`) loads the Nunito font from Google Fonts, so §4 gains Google Fonts. The app itself still loads nothing from other sites. The Gmail row covers `support@toebeans.co.za` too: invitations carry it as their reply address, and Auth0's emails come from it.

**Changes in 0.5:** §3, error reports: the browser's reports now reach Sentry through the app's own server (architecture 1.32 D41), so Sentry no longer receives the phone's address at all.

**Changes in 0.6:** §2, `pushDevices` (architecture 1.34 D43): a device is removed when the person signs out in that browser, and deleted 30 days after it was last used or 14 days after the push service reported it gone, so an uninstalled or lost phone no longer stays on file indefinitely. It also records when the app last opened on it.

**Changes in 0.7:** §2, `pushDevices` (architecture 1.35 D43): signing out no longer removes the device; it's marked signed out and sent nothing until the person signs in there again, and the 30-day deletion still applies. The row records when it was signed out.

**Changes in 0.8:** §2, `users` (architecture 1.44 D47): the version of the terms the person accepted, which confirms they're 18 or older, and when.

**Changes in 0.9:** §4 loses Google Fonts (backlog S19.2): Auth0's login page loads Nunito from the app at `toebeans.co.za`, which serves it with CORS for `auth.toebeans.co.za`. Nothing Toe Beans shows now loads from Google's font servers.

**Changes in 0.10:** §4, Cloudflare (backlog S19.3): its Web Analytics and Real User Measurements are off, so no beacon reports page views or timings; browsers send Cloudflare Network Error Logging reports for requests that fail, as Cloudflare asks of every site it serves. The privacy policy (0.8) says so.

**Changes in 0.11:** §3 gains the household's export (backlog S19.7, architecture D46): made as it's downloaded and never kept by Toe Beans.

**Changes in 0.12:** §2 gains `contacts`, `weights` and `healthNotes`, and the dog's health info (backlog P1-D, architecture D51). A contact can name someone outside the household (a vet, a sitter) with their number and email, entered by the household; the privacy policy (0.10) says so.

**Changes in 0.13:** §2 gains `goals` (backlog P1-A, architecture D52): each dog's training goals, with a stage, where they're worked on as typed, and a history of who changed what and when. Household data like the training records; the privacy policy's *Training and care records* already covers it, so it doesn't change.

**Changes in 0.14:** §2 gains `suggestionDismissals` (backlog P1-B, architecture D54): which starter plan suggestions a household dismissed for each dog. It names no one and records nothing done, so it holds no personal data, isn't in the export, and the privacy policy doesn't change.

This file is public. It describes kinds of data and where they are, never values. It isn't legal
advice. The owner has it read with the policy before other households join (backlog S16).

## 1. Roles

- **Responsible party** (POPIA §1): the owner, who runs Toe Beans as an individual. The Information
  Officer is the owner too, once registered (S16.6).
- **Data subjects:** caregivers who sign in, and people invited by email who haven't joined yet.
  Dogs aren't data subjects, but a dog's records say things about its household: names, routines,
  notes, and photos that may show people or homes.
- **Operators** (POPIA §20–21, *processors* in GDPR terms): the services in §4, each under its own
  terms of service and data processing terms.

## 2. What the app stores (MongoDB Atlas, Cape Town)

Everything here is in the `toe-beans` database on Atlas, AWS `af-south-1`. "Household" means only
that household's members can reach it (NFR-01, NFR-02).

| Collection | Personal data | Whose, who sees it | Why | Kept |
|---|---|---|---|---|
| `users` | Email, display name, avatar URL (from Google), the provider's subject IDs, when each was linked, and which version of the terms they accepted (confirming they're 18 or older) and when | The person. Fellow members see the name and avatar | Sign-in, linking Google and email sign-ins by verified email, showing who did what | Until the person deletes their account (D38). Leaving a household doesn't remove it |
| `households` | Household name, time zone, members (user ID, role, joined date) | Members | Sharing dogs between caregivers; reminders in local time | While it has members. The last to leave deactivates it (D18); it's deleted with everything in it when its only member deletes it or their account, or 30 days after it was deactivated (D38) |
| `invitations` | The invitee's email (email invitations only), who invited, expiry and use. The token is stored only as a hash | The household's members | Inviting a caregiver (FR-02) | 7 days to use, then removed 30 days after it expires (TTL) |
| `dogs` | Name, birth date, adoption date, notes, health info (allergies, medication, microchip, insurance, as typed), the photo's ID | Household | The dog's profile | Until its household is deleted (D38). Archiving keeps it |
| `weights`, `healthNotes` | A dog's weights by day, and dated health notes, with who recorded and who changed each | Household | Care records (FR-15) | Until deleted, or with the household |
| `contacts` | Names, phone numbers, emails, addresses and notes for a household's vets and others who help, who changed each last. Can name people outside the household, given by the household | Household | Reaching the vet and others from any member's phone (FR-15) | Until deleted, or with the household |
| `sessionLogs`, `behaviourEvents` | What was practised or happened, when, notes, emotional state, environment, who recorded it and who changed it last | Household | Training history and reports (FR-05–FR-09) | Until deleted. A deleted entry is purged 30 days later (TTL) |
| `goals` | A dog's training goals: the exercise, its stage, where it's worked on (as typed), how it ended, and a history of each change with who made it | Household | Training goals (FR-11) | Until deleted, or with the household. History is capped per goal |
| `suggestionDismissals` | None: a dog's ID and which starter plan suggestion (an exercise or care prompt from the app's content) was dismissed for it | Household | Not suggesting it again (FR-13) | Until someone chooses *Suggest again*, or with the household |
| `plannedSessions`, `trainingPlans` | Planned times, who planned them | Household | Planning and reminders (FR-04, FR-12) | Until deleted |
| `careTasks` | Care titles, dates, notes, history of changes and who made them | Household | Care tracking and reminders (FR-10, FR-11) | Until deleted. History is capped per task |
| `cues` | Cue words and notes | Household | The shared cue dictionary | Until deleted |
| `pushDevices` | The browser's push endpoint and keys, a label such as "Galaxy S23 FE · Chrome", when the app last opened on it, whether its person signed out there, last success and failures | The person | Sending reminders to that phone (FR-12) | Until the person removes it or deletes their account; otherwise 30 days after the app last opened on it or it last took a reminder (TTL), or 14 days after the push service reported it gone. Signed out, it's sent nothing until they sign in there again (D43) |
| `reminderPreferences` | What the person wants reminding of, and when | The person | Reminders | Until the account is deleted (D38) |
| `reminders` | Ledger of reminders: whose, for which item, when due, sent or failed | The person; the tick | Not sending a reminder twice (D27) | 30 days from creation (TTL), or sooner with the account or household |
| `sessions` | The user ID, a hash of the cookie's token, created and expiry times | The person | Staying signed in | 90 days sliding, at most 400 days, then removed (TTL). Never backed up |
| `pendingSignIns` | PKCE checks and the page to return to, for 10 minutes | Nobody | Finishing a sign-in | 10 minutes (TTL). Never backed up |
| `_migrations`, `_locks` | None | — | Running the app | — |

The rate limiter keys on the client's address in process memory only, and forgets it on restart
(architecture §7). Neither the app's logs nor Sentry receive the address.

## 3. Outside the database

| What | Where | Personal data | Kept |
|---|---|---|---|
| Dog photos | Cloudflare R2 `toe-beans-photos`, Europe location hint | The image, re-encoded with its metadata (EXIF, location) removed (S3) | Until replaced, or its household is deleted (D38) |
| Backups | R2 `toe-beans-backups`, Europe. The dump is encrypted with `age` to the owner's key | Everything in §2 except `sessions` and `pendingSignIns`, plus every photo | Dumps 30 days; replaced or deleted photos 30 days in `photos/replaced/`; current photos while they exist (D36) |
| App logs | Google Cloud Logging, project `toe-beans-co-za` | Internal user, household and item IDs, route IDs and errors. Emails, tokens, cookies and push endpoints are redacted (NFR-12) | 30 days |
| Platform request logs | Cloud Logging (Cloud Run request logs) | Full URLs (which can hold an invitation token, D34), user agent, timing | 30 days, readable by the owner only |
| Error reports | Sentry, EU (Frankfurt) | Stack traces and scrubbed messages. Request, user, cookies, headers and IP are dropped before sending. The browser's reports go through the app's server, which passes on nothing about the phone's request, so Sentry never sees its address, and storing IPs is also blocked by a project setting | 30 days (free plan) |
| The household's export | Made on request for an owner (D46) and streamed to their browser | The household's records and members' names, emails and roles, and its photos; no sign-in identities, sessions, devices or invitations | Not kept by Toe Beans: nothing is written on the server, and the file is the owner's once downloaded |
| In the browser | The phone | The session cookie (`__Host-` prefixed, HTTP-only), a sign-in cookie for 10 minutes, `localStorage` for theme, banners dismissed and the active dog, and the service worker's cache of the app and photos | Until signed out, cleared or uninstalled |

## 4. Operators and transfers abroad

POPIA §72 allows personal data to leave South Africa to a country, or under a binding agreement,
with protection substantially similar to POPIA. The EU's GDPR is accepted as that (architecture
§3.4). "Data" here means personal data only.

| Operator | What it gets | Where | §72 basis | Its retention |
|---|---|---|---|---|
| MongoDB Atlas | §2 | South Africa (Cape Town) | Not a transfer | As §2 |
| Auth0 (Okta) | Email, name, avatar URL, password hash for email sign-in, sign-in logs with IP and device | EU | GDPR-adequate region; Okta's DPA | Account until the person deletes theirs in the app, which deletes it at Auth0 too (D38). Logs 1 day (free plan) |
| Google | For Google sign-in: that the person signed in to Toe Beans. Google's OAuth client is the owner's | US and global | The person chooses Google sign-in and has their own account with Google | Google's own |
| Cloudflare | Every request passes the edge: address, URL, user agent. Browsers report requests that fail to Cloudflare (Network Error Logging: the URL, the error, the address). R2 holds photos and backups. Worker logs, Web Analytics and Real User Measurements are off | Global edge; R2 in Europe | EU storage; Cloudflare's DPA with SCCs for the edge | Request analytics are aggregate. Security events (S17.3's WAF rule) keep addresses for 30 days |
| Google Cloud | Runs the app. Sees requests and holds logs (§3) and secrets | South Africa (`africa-south1`); Scheduler in `me-central1` carries no personal data | Not a transfer for the app and its logs | 30 days for logs |
| The owner's Gmail, through Cloudflare Email Routing (in) and Resend (out) | Mail to and from `privacy@toebeans.co.za` and `support@toebeans.co.za` (where replies to invitations and Auth0's emails go): the sender's address and whatever they write, such as a request to see or delete their data. Cloudflare forwards it without keeping it | Google: US and global; Resend: EU | The person chooses to write to us | A year after the request is answered, then deleted by the owner |
| Resend | Invitation emails: the invitee's address, the inviter's name, household name and link. Auth0's verification and password emails: the person's address | EU: the domain sends from Ireland (`eu-west-1`) | GDPR-adequate region | Email logs 30 days |
| Sentry | §3 | EU | GDPR-adequate region | 30 days |
| Web push services (Google FCM for Chrome) | The endpoint, and each reminder encrypted end to end, so the service can't read it | Global | Chosen by the browser, not the app; the content is encrypted | Undelivered messages until the reminder's TTL |
| GitHub | No personal data. Backups run there, but the dump goes straight to R2 encrypted and the log names no objects and counts nothing | US | — | — |
| Better Stack | No personal data: it calls `/readyz` and receives heartbeats | EU and US | — | — |

## 5. What Toe Beans doesn't collect

No analytics or tracking, no advertising, no location, no contacts, no cookies beyond the
essential two (so no consent banner, S16.2), and no data from other apps. Exercise content is
the curated library, not personal data. Push notifications show only what the household entered
(a dog's name, an exercise, a care task).

## 6. Open points for S16.2 and S16.5

1. **Deleting an account** — settled by S16.5 (D38): *More → Delete account* deletes the Auth0
   users, devices, reminder settings, ledger entries, sessions and the user.
2. **Deleting a household** — settled (D38): by its only member, with its only member's account,
   or by the tick 30 days after the last person left. Photos and every document with its ID go;
   other households aren't touched.
3. **Who-did-what after someone leaves** — settled (D38): records keep the deleted person's ID,
   which names nobody once the user is gone, and show "a former member".
4. **Disabled push devices** — settled: they go with the account, or when the person removes
   them or signs out everywhere. No separate clean-up.
5. **Backups** keep deleted data for up to 30 days. The policy says so (D36).
6. **Resend's region** is settled: the domain sends from Ireland (`eu-west-1`), so it's in the EU
   like Auth0 and Sentry.
7. **Retention at the operators** is confirmed by the owner: Auth0's logs 1 day, Resend's email
   logs 30 days, Cloudflare's security events 30 days.
8. **Invitees who never join.** Their address is in `invitations` for up to 37 days and was sent
   through Resend. The policy names this, since they never agreed to anything.
9. **Privacy correspondence** — settled: it sits in the owner's Gmail, outside South Africa, and
   is deleted a year after the request is answered, long enough to show it was handled. The
   policy says so (§4, §5).
