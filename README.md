# Prose by Litegral

Another way to use Obsidian, packed with all the goodies 🎁

[![Prose demo](docs/images/film.webp)](https://prose.litegral.com/#video)

[Demo video with sound](https://prose.litegral.com/#video) (1 minute)

## Features

Each feature can be turned off in the settings.

### Tags

![Nested tags in the sidebar](docs/images/tags.png)

- Tags are listed in the sidebar. Click one to see its notes.
- Nested tags, like `#travel/trains`, can be folded.
- Each tag gets an icon based on its meaning. You can change it.
- Notes created while viewing a tag get that tag.
- Rename a tag in all notes, with undo.

### Media gallery

![Media gallery](docs/images/gallery.png)

- Shows all images, PDFs, audio, video and other files in your vault.
- Search by file name, or by the name of a note that uses the file.
- Drag files into your note, copy images, rename and delete.
- Filter by type, or show files that are not in any note.

### Private notes

![Locked note](docs/images/private-note.png)

- Lock a note with a password. The text is encrypted in the file.
- Unlock with Windows Hello on Windows.
- Read [the limits](#about-private-notes) before you use it.

### Note list

![Note list with a canvas](docs/images/canvas.png)

- Shows a preview, tags, images and the date of each note.
- Includes canvases.
- Sort by newest, recently edited or title.
- Pin notes to the top.
- Select several notes with Shift or Alt and click, then move, pin or delete them together.

### Templates

- Right-click a note and choose **Save as template**.
- Start one with **From template**, beside the new note button. Or type `/` and its name in a note.
- Uses the templates folder you already have in Obsidian or Templater.
- Find and edit templates in the media gallery.

### Bases and properties

- See all your bases under Notes.
- A note made in a base is named by its file name. Click the name at the top to change it.
- Hide a base's notes from the note list: right-click the base. This works for simple filters, such as a tag or a folder.
- Properties are behind a small **i** in the corner of the note.

### On your phone

- Obsidian opens to your notes. Swipe right in a note to come back to them.
- One round button starts a new note. Hold it for templates and private notes.
- Tap the name above the list for your tags, To-do, Private and Bases.
- Hold a note to lock it, delete it or save it as a template.

### Editor

![Slash menu](docs/images/slash-menu.png)

- **Titles:** the first line of a note is its title, and the file name follows it. Notes you named yourself keep their name, unless they start with a main heading. A setting makes the first line the title of every note.
- **Ready to read:** notes open without a cursor. Click or press Enter to write.
- **Headings:** the `#` is hidden. Click the small H1 beside a heading to change its level.
- **Writing hints:** a faint line invites you to write in a new note, or when you pause.
- **To-do and Private:** see every note with unfinished tasks, or all your private notes, right under Notes.
- **Slash menu:** type `/` to insert headings, lists, tables and more. Shortcuts work too, like `/2` for a second-level heading.
- **Table of contents:** hover over the bars at the right edge to see the headings.
- **Focus mode:** hides everything but the note while you type with the sidebars closed. The command **Focus mode** closes the sidebars for you, and you can give it a shortcut.
- **Blank notes:** new notes left empty are removed.

## Install

**[Get Prose from Obsidian's community plugins](https://community.obsidian.md/plugins/prose-by-litegral)**

Click **Add to Obsidian**, then **Install** and **Enable**. If this is your first plugin, click **Exit Restricted mode**, then **Add to Obsidian** again.

![Installing Prose from the community plugins](docs/images/add.webp)

### Other ways

<details>
<summary>BRAT</summary>

![Installing BRAT, then Prose](docs/images/install.webp)

Use the two buttons under **Other ways to install** on [prose.litegral.com](https://prose.litegral.com/#install), as in the clip. Or do it yourself:

1. Open **Settings → Community plugins**. Click **Exit Restricted mode** if you see it.
2. Click **Browse**, then install and enable [BRAT](https://github.com/TfTHacker/obsidian42-brat).
3. In BRAT's settings, click the **+** next to **Beta plugin list**.
4. Paste `https://github.com/litegral/prose` and select **Latest version**.
5. Keep **Enable after installing the plugin** on, and click **Add plugin**.

</details>

<details>
<summary>By hand</summary>

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/litegral/prose/releases/latest).
2. Put them in `.obsidian/plugins/prose-by-litegral/` in your vault.
3. Restart Obsidian, open **Settings → Community plugins**, and enable **Prose by Litegral**.

</details>

Available on all platforms supported by Obsidian. Requires Obsidian 1.16.2 or later.

## About private notes

Right-click a note and choose **Lock note**. The text is encrypted with AES-256-GCM. The key is protected by your password (PBKDF2, 600,000 rounds). Notes lock again after 5 minutes, or a time you choose.

- **A forgotten password cannot be recovered.**
- The file name, properties, dates and images are not encrypted.
- Locking a note removes its older versions from File recovery. Copies in sync services, backups or Git are not removed.
- Locked notes can only be read with Prose. Remove the locks before you uninstall it.
- The encryption has not been reviewed by a security expert.

## Privacy and compatibility

- Prose does not use the network and does not track anything.
- Windows Hello uses Windows PowerShell to show the prompt, and Windows stores a key for it. Prose reads no other files outside your vault.
- Prose uses Electron IPC only to keep unlocked private notes out of the page copy Obsidian saves.
- Some features use undocumented parts of Obsidian and may break after an Obsidian update. If that happens, turn the feature off and open an issue.
- If another plugin changes the sidebar, tabs or titles, turn off the matching feature in one of them.

## Development

```
npm install
npm run build      # writes main.js
npm test           # quick tests
npm run test:app   # tests in a temporary copy of Obsidian; yours is not touched
```

[AGENTS.md](AGENTS.md) explains how the code is organized.

## Support

[Ko-fi](https://ko-fi.com/litegral)

## License

[MIT](LICENSE). Prose includes data from Lucide and Minish Lab; see [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md).
