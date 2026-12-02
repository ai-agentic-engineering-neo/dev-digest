import { createHash } from 'node:crypto';
import type { Hasher } from '../application/ports.js';

export class Sha256Hasher implements Hasher {
  sha256(text: string): string {
    return createHash('sha256').update(text, 'utf8').digest('hex');
  }
}
