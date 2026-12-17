require('dotenv').config();
const { spawnSync } = require('child_process');

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('MONGO_URI is required');
  process.exit(1);
}
const out = process.argv[2] || `backups/sakhisilai-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
require('fs').mkdirSync(require('path').dirname(out), { recursive: true });
const result = spawnSync('mongodump', ['--uri', uri, '--out', out], { stdio: 'inherit' });
if (result.error) {
  console.error(`mongodump failed: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status || 0);
