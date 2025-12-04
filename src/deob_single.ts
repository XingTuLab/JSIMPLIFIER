// src/deob_single.ts
import { deobfuscateFile } from './commands/deobfuscate.js';

const filePath = process.argv[2];
if (!filePath) {
  console.error('No file path provided');
  process.exit(1);
}

deobfuscateFile(filePath, {})
  .then(() => {
    console.log('done');
    process.exit(0);
  })
  .catch(e => {
    console.error('error:', e && e.stack ? e.stack : e);
    process.exit(2);
  });