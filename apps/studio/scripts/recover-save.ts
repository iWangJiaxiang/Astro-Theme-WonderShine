import { LocalRepository } from '../server/repository.js';
import { resolve } from 'node:path';

const [root, confirmation] = process.argv.slice(2);
if (!root || confirmation !== '--workers-stopped') throw new Error('Usage: recover-save <site-root> --workers-stopped');
await new LocalRepository(resolve(root)).recoverInterruptedSave();
console.log('Interrupted save rolled back. Reload open editors before saving.');
