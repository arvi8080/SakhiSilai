const { spawnSync } = require('child_process');

const uri = process.env.MONGO_URI;
const dump = process.argv[2];
if (!uri || !dump) {
  console.error('Usage: MONGO_URI=... npm run db:restore -- <dump-directory>');
  process.exit(1);
}
const result = spawnSync('mongorestore', ['--uri', uri, '--drop', dump], { stdio: 'inherit' });
if (result.error) {
  console.error(`mongorestore failed: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status || 0);
