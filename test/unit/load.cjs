// Loads one source file the way Obsidian would, so a test can replace "obsidian" with its own stand-in first.
const Module = require('module');
const path = require('path');
const { buildSync } = require('esbuild');

exports.load = (file) => {
  const entry = path.resolve(__dirname, '../..', file);
  const { outputFiles } = buildSync({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'cjs',
    external: ['obsidian', 'electron', 'child_process', '@codemirror/*'],
    loader: { '.txt': 'empty', '.bin': 'empty', '.json': 'empty' },
  });
  const module = new Module(entry);
  module.paths = [];
  module._compile(outputFiles[0].text, entry);
  return module.exports;
};
