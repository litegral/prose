# Prose by Litegral

A cleaner, calmer place to write in Obsidian. Prose tidies the window around your notes, and adds a few things that make writing nicer. Everything can be turned off on its own in the settings.

![Prose with the sidebar, the note list and a note](docs/images/overview.png)

## What you get

**Writing**

- **Titles without a second title.** The first line of a note is its title, and the file name follows it. Notes you named yourself keep their name.
- **Quiet headings.** Type `#` and a space, and the `#` disappears. A small H1 beside the heading lets you change it.
- **Slash menu.** Type `/` for headings, lists, to-dos, tables and more. Shortcuts work too: `/2` for a second-level heading, `/-` for a list.
- **Focus mode.** Close the sidebars, and everything but your note fades while you type. Move the mouse to bring it back.
- **Headings beside the note.** Small bars at the right edge show where you are. Point at them for the list.
- **Temporary blank notes.** A new note you leave empty disappears.

**Sidebar**

- **Note list** with a preview, images, tags and dates, next to your canvases and bases.
- **Nested tags** that fold. A note you create while viewing a tag gets that tag. Right-click a tag to rename it in every note, with undo.
- **Tag icons**, chosen by meaning. This happens on your computer.

**Private notes**

- Lock a note with a password. On Windows you can also use Windows Hello.

![The slash menu in the light theme](docs/images/slash-menu.png)

## Install

In Obsidian, open **Settings → Community plugins → Browse**, search for **Prose by Litegral**, then install and enable it.

To install it by hand, download `main.js`, `manifest.json` and `styles.css` from the latest release into `.obsidian/plugins/prose-by-litegral/` in your vault, then enable the plugin.

Prose needs Obsidian 1.16.2 or later on a computer. It is tested on Windows. macOS and Linux should work, but have not been tested on a real machine.

## Private notes

![A locked note](docs/images/private-note.png)

Right-click a note and choose **Lock note**. Its text is encrypted in the file with AES-256-GCM, with a key protected by your password (PBKDF2, 600,000 rounds). Notes lock again after 5 minutes, or a time you choose.

Please know before you rely on it:

- **There is no way to recover a forgotten password.** Keep it somewhere safe.
- The file name, properties, dates and images of a locked note are **not** encrypted.
- Locking a note removes its older versions from Obsidian's File recovery. Copies made elsewhere before that, such as in a sync service, a backup or Git, stay readable.
- You need Prose to read a locked note, so remove the lock from your notes before you uninstall it.
- It has not been reviewed by a security expert.

## Good to know

- **Prose never uses the network.** No account, no tracking, no ads. The links in the settings open in your browser.
- **Outside your vault:** if you turn on Windows Hello, Prose starts Windows PowerShell to show the prompt, and Windows keeps a key for it. Prose reads no other files outside your vault.
- **Obsidian's internals:** some features rely on parts of Obsidian that are not documented for plugins, so an Obsidian update can break them until Prose is updated. If something looks wrong, turn that feature off in the settings, and please open an issue.
- If you use another plugin that changes the sidebar, tabs or titles, turn off the matching feature in one of them.

## Development

```
npm install
npm run build      # writes main.js
npm test           # quick tests
npm run test:app   # tests in a temporary copy of Obsidian; yours is not touched
```

[AGENTS.md](AGENTS.md) explains how the code is organized.

## Support

If you enjoy Prose, you can [support it on Ko-fi](https://ko-fi.com/litegral).

## License

[MIT](LICENSE). Prose includes data from Lucide and Minish Lab; see [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
