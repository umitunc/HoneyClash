import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const ROOT = process.cwd();
const SSH_HOST = 'truncgil_ubuntu';
const DOMAIN = 'honeyclush.truncgil.com';
const REMOTE_APP_DIR = `/home/truncgil/web/${DOMAIN}/app`;
const PM2_NAME = 'honeyclush-online';
const APP_PORT = 4085;

function run(cmd, args, opts = {}) {
  const res = spawnSync(cmd, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32' && cmd === 'npm',
    ...opts,
  });
  if (res.status !== 0) {
    throw new Error(`Command failed (${res.status}): ${cmd} ${args.join(' ')}`);
  }
  return res;
}

function bumpSemver(current, mode) {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(current.trim());
  if (!m) throw new Error(`Invalid semver in package.json: ${current}`);
  let [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];

  if (mode === 'same') return current;
  if (mode === 'major') return `${major + 1}.0.0`;
  if (mode === 'minor') return `${major}.${minor + 1}.0`;
  if (mode === 'patch' || !mode) return `${major}.${minor}.${patch + 1}`;
  if (/^\d+\.\d+\.\d+$/.test(mode)) return mode;

  throw new Error(`Unknown version bump mode "${mode}". Use: patch | minor | major | same | X.Y.Z`);
}

async function main() {
  const mode = (process.argv[2] || 'patch').trim().toLowerCase();
  const pkgPath = path.join(ROOT, 'package.json');
  const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8'));
  const prevVersion = pkg.version || '1.0.0';
  const nextVersion = bumpSemver(prevVersion, mode);

  console.log(`\n================================================`);
  console.log(`  HoneyClash Online Publish: v${prevVersion} -> v${nextVersion}`);
  console.log(`  Target: https://${DOMAIN} (${SSH_HOST}:${APP_PORT})`);
  console.log(`================================================\n`);

  if (nextVersion !== prevVersion) {
    pkg.version = nextVersion;
    await fs.writeFile(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  }

  // Write public/version.json (UTF-8 without BOM) so build embeds version metadata
  await fs.mkdir(path.join(ROOT, 'public'), { recursive: true });
  await fs.writeFile(
    path.join(ROOT, 'public', 'version.json'),
    JSON.stringify(
      {
        name: pkg.name,
        version: nextVersion,
        builtAt: new Date().toISOString(),
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  console.log('[1/5] Running typecheck, unit tests & production Vite build...');
  run('npm', ['run', 'typecheck']);
  run('npm', ['test']);
  run('npm', ['run', 'build']);

  console.log('[2/5] Packing release archive...');
  const tarName = `release-v${nextVersion}.tar.gz`;
  const tarPath = path.join(ROOT, tarName);
  run('tar', [
    '-czf',
    tarName,
    'dist',
    'src/server',
    'src/shared',
    'package.json',
    'package-lock.json',
  ]);

  console.log(`[3/5] Uploading ${tarName} over SSH stream to ${SSH_HOST}...`);
  const tarBytes = await fs.readFile(tarPath);
  const uploadRes = spawnSync(
    'ssh',
    [SSH_HOST, `mkdir -p ${REMOTE_APP_DIR} && cat > /tmp/${tarName}`],
    { input: tarBytes, stdio: ['pipe', 'inherit', 'inherit'] },
  );
  await fs.unlink(tarPath).catch(() => {});
  if (uploadRes.status !== 0) {
    throw new Error(`SSH upload failed with exit code ${uploadRes.status}`);
  }

  console.log('[4/5] Extracting, installing production dependencies & restarting PM2...');
  const remoteScript = [
    'set -e',
    `cd ${REMOTE_APP_DIR}`,
    'rm -rf dist src',
    `tar -xzf /tmp/${tarName} -C ${REMOTE_APP_DIR}`,
    `rm -f /tmp/${tarName}`,
    'if [ ! -d node_modules ] || [ ! -x node_modules/.bin/tsx ]; then npm ci; fi',
    `chown -R truncgil:truncgil ${REMOTE_APP_DIR}`,
    `if pm2 describe ${PM2_NAME} >/dev/null 2>&1; then`,
    `  PORT=${APP_PORT} pm2 restart ${PM2_NAME} --update-env`,
    'else',
    `  PORT=${APP_PORT} pm2 start npm --name ${PM2_NAME} -- start`,
    'fi',
    'pm2 save',
    `echo "Deployed v${nextVersion} cleanly."`,
    '',
  ].join('\n');

  const deployRes = spawnSync('ssh', [SSH_HOST, 'bash', '-s'], {
    input: Buffer.from(remoteScript, 'utf8'),
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (deployRes.status !== 0) {
    throw new Error(`Remote deploy failed with exit code ${deployRes.status}`);
  }

  console.log(`[5/5] Verifying live health endpoint at https://${DOMAIN}/health ...`);
  await new Promise((r) => setTimeout(r, 2000));
  const healthRes = await fetch(`https://${DOMAIN}/health`);
  const healthText = await healthRes.text();
  if (!healthRes.ok) {
    throw new Error(`Health check failed (HTTP ${healthRes.status}): ${healthText}`);
  }
  console.log(`  [LIVE OK] HTTP ${healthRes.status} -> ${healthText}`);
  console.log(`\nPublished HoneyClash Online v${nextVersion} -> https://${DOMAIN}\n`);
}

main().catch((err) => {
  console.error('\n[PUBLISH FAILED]', err.message || err);
  process.exit(1);
});
