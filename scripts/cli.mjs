import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(serverDir, '..');

function resolveModuleEntry(relPath) {
  const localCandidate = path.resolve(serverDir, 'node_modules', relPath);
  if (fs.existsSync(localCandidate)) return localCandidate;
  const rootCandidate = path.resolve(rootDir, 'node_modules', relPath);
  if (fs.existsSync(rootCandidate)) return rootCandidate;
  throw new Error(`Unable to locate ${relPath} in server/node_modules or root node_modules`);
}

const command = process.argv[2] || 'build';

if (command === 'typecheck') {
  const tscBin = resolveModuleEntry('typescript/bin/tsc');
  execFileSync(process.execPath, [tscBin, '-p', path.join(serverDir, 'tsconfig.json'), '--noEmit'], {
    stdio: 'inherit',
    cwd: serverDir,
  });
} else if (command === 'build') {
  const tscBin = resolveModuleEntry('typescript/bin/tsc');
  execFileSync(process.execPath, [tscBin, '-p', path.join(serverDir, 'tsconfig.json'), '--noEmit'], {
    stdio: 'inherit',
    cwd: serverDir,
  });

  const esbuildPath = resolveModuleEntry('esbuild/lib/main.js');
  const esbuild = await import(esbuildPath);
  const distDir = path.join(serverDir, 'dist');
  fs.mkdirSync(distDir, { recursive: true });

  await esbuild.build({
    entryPoints: [path.join(serverDir, 'index.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    outfile: path.join(distDir, 'index.mjs'),
    packages: 'external',
    sourcemap: false,
    logLevel: 'info',
  });

  await esbuild.build({
    entryPoints: [path.join(serverDir, 'api', 'index.ts')],
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'esm',
    outfile: path.join(distDir, 'api.mjs'),
    packages: 'external',
    sourcemap: false,
    logLevel: 'info',
  });
} else {
  console.error(`Unknown server CLI command: ${command}`);
  process.exit(1);
}
