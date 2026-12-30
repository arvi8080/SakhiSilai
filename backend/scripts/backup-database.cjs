require('dotenv').config();
const { spawnSync } = require('child_process');

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('MONGO_URI is required');
  process.exit(1);
}
const out = process.argv[2] || `backups/sakhisilai-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
require('fs').mkdirSync(require('path').dirname(out), { recursive: true });
const result = spawnSync('mongodump', [`--uri=${uri}`, '--out', out], { stdio: 'pipe', encoding: 'utf8' });
if (result.error) {
  console.error(`mongodump failed: ${result.error.message.replace(uri, '[REDACTED_URI]')}`);
  process.exit(1);
}
if (result.status !== 0) {
  const safeErr = String(result.stderr || '').replaceAll(uri, '[REDACTED_URI]').slice(0, 1000);
  console.error(`mongodump exited with status ${result.status}: ${safeErr}`);
  process.exit(result.status || 1);
}
console.log(`Backup written to ${out}`);
process.exit(0);
