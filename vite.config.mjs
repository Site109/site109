import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import ts from 'typescript';
import { defineConfig } from 'vite';

async function listFiles(root, directory = '') {
  const entries = await readdir(resolve(root, directory), { withFileTypes: true });
  const files = await Promise.all(entries.map(entry => {
    const path = directory ? directory + '/' + entry.name : entry.name;
    return entry.isDirectory() ? listFiles(root, path) : [path];
  }));
  return files.flat();
}

function offlineBuild(version) {
  return {
    name: 'site109-offline',
    apply: 'build',
    async writeBundle({ dir }) {
      if (this.environment.name !== 'client') return;
      const source = await readFile(new URL('./src/worker/sw.ts', import.meta.url), 'utf8');
      const paths = (await listFiles(dir))
        .filter(path => path !== 'sw.js' && path !== 'version.json' && path !== '_headers' && !path.startsWith('portal/'))
        .sort();
      const revision = createHash('sha256').update(source);
      for (const path of paths) {
        const bytes = await readFile(resolve(dir, path));
        revision.update(JSON.stringify(path)).update(createHash('sha256').update(bytes).digest());
      }
      const rev = revision.digest('hex').slice(0, 16);

      const worker = ts.transpileModule(source, {
        compilerOptions: {
          target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None, alwaysStrict: true,
        },
      }).outputText
        .replace('__SITE109_VERSION__', JSON.stringify(version))
        .replace('__SITE109_REVISION__', JSON.stringify(rev))
        .replace('__SITE109_ASSETS__', JSON.stringify(paths));
      await Promise.all([
        writeFile(resolve(dir, 'sw.js'), worker),
        writeFile(resolve(dir, 'version.json'), JSON.stringify({ version, revision: rev })),
      ]);
    },
  };
}

function multiEntryClient() {
  return {
    name: 'site109-multi-entry',
    configEnvironment(name) {
      if (name !== 'client') return;
      return {
        build: {
          rollupOptions: {
            input: {
              main: resolve('index.html'),
              portal: resolve('portal/index.html'),
            },
          },
        },
      };
    },
  };
}

export default defineConfig(async () => {
  const pkg = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'));
  const version = typeof pkg.version === 'string' ? pkg.version : '0.0.0';
  const hosted = process.env.SITE109_CLOUDFLARE === '1';
  const plugins = [multiEntryClient(), offlineBuild(version)];
  if (hosted) {
    const { cloudflare } = await import('@cloudflare/vite-plugin');
    plugins.push(cloudflare());
  }
  return {
    base: './',
    define: { __APP_VERSION__: JSON.stringify(version) },
    build: { target: 'es2020', modulePreload: false },
    plugins,
  };
});
