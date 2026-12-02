// Prints a new VAPID key pair for Web Push (architecture §6.2), to paste into .env (or, for prod,
// the platform's secret store). Keep a pair for good: a new one stops reminders to every device
// until its Notifications screen opens and subscribes again.
import { createECDH } from 'node:crypto';

const ecdh = createECDH('prime256v1');
ecdh.generateKeys();
// A blank line first: appended with `>> .env` to a file without a final newline, the first key
// would otherwise join the last line.
console.log('');
console.log(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString('base64url')}`);
// Padded to 32 bytes: Node drops the private key's leading zero bytes, which would make about one
// key in 256 too short for the config (web-push issue #295).
const privateKey = Buffer.from(ecdh.getPrivateKey('hex').padStart(64, '0'), 'hex');
console.log(`VAPID_PRIVATE_KEY=${privateKey.toString('base64url')}`);
