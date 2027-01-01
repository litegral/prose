# Prose

An Obsidian plugin that makes Obsidian calm, focused and private. Plain JavaScript, bundled with esbuild.

## The promise

Calm first: fewer things on screen, nothing that moves or asks for attention. Never lose or leak what someone wrote. When goals conflict: safe, then calm, then fast, then pretty.

## Folder map

- `src/main.js`: starts each feature and holds the options.
- `src/features/`: titles and temporary blank notes.
- `src/editor/`: slash menu, headings, the heading bars and the properties button.
- `src/layout/`: panes, sidebar header, tab bar and focus mode.
- `src/mobile/`: the phone layout, the top of the list, its sheet and the bar above the keyboard.
- `src/note-list/`: the note list and its previews.
- `src/bases/`: which notes a base keeps out of the note list.
- `src/media/`: the gallery of attachments.
- `src/tags/`: tag list, icons and renaming.
- `src/templates/`: starting notes from templates, and saving notes as them.
- `src/private-notes/`: encryption, dialogs and Windows Hello.
- `src/settings/`: the options, the guide and the settings page.
- `src/notes.js`, `src/events.js`: shared helpers and event names.
- `styles.css`: all styles. `data/`: what the tag icons need.
- `test/unit/`: quick tests. `test/app/`: tests in a real Obsidian.

`main.js` in the root is built. Never edit or commit it.

## Commands

- `npm run build`, or `npm run dev` to build on every change.
- `npm test` after any change. `npm run lint` before a commit: no errors.
- `npm run test:app` before a release, or `node test/app/run.mjs headings titles` for a few. It starts its own Obsidian and never touches the user's.

## Code

- Each feature is a `Component` that undoes everything when it is unloaded. Turning a feature off must leave Obsidian as it was.
- A new feature gets a row in `src/settings/options.js`. Its body class, such as `litegral-no-focus-mode`, is there while it is off.
- Undocumented parts of Obsidian may be missing in another version. Check that they exist, and do nothing if they do not.
- Use Obsidian's CSS variables, so every theme works. Check light and dark.
- The theme decides colors, fonts and shapes. Prose decides where things go: use `!important` for a position or size that a theme could break, and say why.
- Saved keys and CSS classes start with `litegral`. Do not rename saved keys: people would lose their settings.
- Comments say why, in plain words.

## Safety

- Change notes with `vault.process`, and only if the text is still what was read.
- Delete only blank notes that Prose created itself.
- The text of a private note must never reach the disk, the metadata cache, a log or the page of a locked note. `lock`, `private-notes` and `private-snapshot` check this; run them after any change near private notes.
- Do not change the format of locked notes without still reading the old one.
- No network requests, and no tracking.

## Words people see

- Short, plain sentences. Sentence case. No jargon.
- Do not name other apps as the inspiration.

## Release

1. Set the version in `manifest.json`, and add it to `versions.json` with the oldest Obsidian version it was tested on.
2. Run `npm run lint`, `npm test` and `npm run test:app`.
3. Push a tag with exactly that version, without a "v". GitHub drafts the release; check it, then publish it.
