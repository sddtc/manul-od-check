// Writes docs/capacity.md from the checker's own arithmetic. Run with `npm run docs` (builds first).
import { writeFileSync } from 'node:fs';
import { capacityDoc } from '../dist/test/support/capacity-doc.js';

writeFileSync(new URL('../docs/capacity.md', import.meta.url), capacityDoc());
console.log('wrote docs/capacity.md');
