// Bundles src/ into main.js, the file Obsidian loads. "--watch" builds again on every change.
import esbuild from 'esbuild';
import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

// The files in data/ are bundled compressed, as base64. src/tags/tag-icons.js unpacks them.
const compressedData = {
  name: 'compressed-data',
  setup(build) {
    build.onLoad({ filter: /[\\/]data[\\/][^\\/]+$/ }, async ({ path }) => ({
      contents: deflateSync(await readFile(path), { level: 9 }).toString('base64'),
      loader: 'text',
    }));
  },
};

const licenses = await readFile('THIRD-PARTY-LICENSES.md', 'utf8');
const options = {
  entryPoints: ['src/main.js'],
  outfile: 'main.js',
  bundle: true,
  format: 'cjs',
  target: 'es2022',
  charset: 'utf8',
  external: ['obsidian', 'electron', 'child_process', '@codemirror/*'],
  plugins: [compressedData],
  banner: { js: '/* Prose by Litegral. Built from the files in src/, which are easier to read. */' },
  footer: { js: `/*\n${licenses.replaceAll('*/', '* /').trim()}\n*/` },
  logLevel: 'info',
};

if (process.argv.includes('--watch')) await (await esbuild.context(options)).watch();
else await esbuild.build(options);
