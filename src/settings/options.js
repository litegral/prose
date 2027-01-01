import { Platform } from 'obsidian';

// Everything on the settings page. All are on unless turned off. Turning one off unloads its component,
// if it has one, and adds a class like litegral-no-focus-mode to the body, which styles.css checks.
export const OPTIONS = {
  Phone: [
    ['phoneLayout', 'Simple phone layout', 'Open to your notes, with one button for a new note. Swipe right in a note to go back to them. Off brings back Obsidian\'s own buttons.'],
    ['phoneBar', 'Simple keyboard bar', 'Show headings, to-dos, lists, photos and tags above the keyboard. If you chose your own buttons in Obsidian, those stay.'],
  ],
  Writing: [
    ['focusMode', 'Focus mode', 'With the sidebars closed, everything but your note fades while you type. Move the mouse to bring it back. The command Focus mode closes the sidebars for you, and you can give it a shortcut under Hotkeys.'],
    ['restingNotes', 'Open notes without a cursor', 'Notes open ready to read. Click or press Enter to write. New notes still open ready to type.'],
    ['writingHints', 'Writing hints', 'A faint line invites you to write in a new note, and on an empty line when you pause.'],
    ['hintsAlways', 'Always show the hint', 'Show it on every empty line at once, without waiting for a pause.', 'writingHints'],
    ['slashMenu', 'Slash menu', 'Type / to add headings, lists, tables and more. Turn it off here if you use another plugin for this. It steps aside for Obsidian\'s own Slash commands.'],
    ['titles', 'Name notes after their first line', 'The first line is the note\'s title, and the file name follows it. Notes you named yourself keep their name, unless they start with a main heading.'],
    ['firstLineAlways', 'Show the first line instead of the file name', 'For notes whose file you named yourself. Editing the first line then renames the file.', 'titles'],
    ['blankNotes', 'Temporary blank notes', 'A new note you leave without typing anything disappears.', 'titles'],
    ['templates', 'Templates', 'Start a note from a template, or save a note as one. Uses the templates you already have in Obsidian or Templater.'],
    ['tagIcons', 'Tag icons', 'Show an icon for each tag, chosen by its meaning. Right-click a tag in the sidebar to change it.'],
  ],
  'Private notes': [
    ['privateNotes', 'Lock notes', 'Right-click a note and choose Lock note. Its text is encrypted until you unlock it.'],
  ],
  Sidebar: [
    ['panes', 'Three panes', 'Put the sidebar buttons in their own column, next to the note list. Off brings back Obsidian\'s sidebar.'],
    ['hideRibbon', 'Hide the ribbon', 'Hide Obsidian\'s strip of buttons at the left edge of the window.'],
    ['smartLists', 'To-do, Private and Bases under Notes', 'See all notes with unfinished tasks, all private notes, or all bases. Each shows only when there are some.', 'panes'],
    ['tagList', 'Tags in the sidebar', 'List your tags under the buttons. Click one to see its notes.', 'panes'],
    ['capitalTags', 'Capitalize tags in the sidebar', 'Start each tag with a capital letter there. Your notes stay as you wrote them. Off shows tags exactly as typed.', 'tagList'],
    ['foldArrows', 'Show arrows on folded items', 'Keep the arrow in view on Notes and tags while they are folded. Off shows it on hover.', 'panes'],
    ['otherFiles', 'Canvases and bases in the note list', 'Show them next to your notes. Bases stay out while they have their own list under Notes.'],
    ['cardImages', 'Images in the note list', 'Show small previews of a note\'s images.'],
    ['media', 'Media', 'A button beside the vault name opens all your pictures, PDFs and other files as a gallery.'],
    ['quietVault', 'Minimal vault name', 'Show only the vault name, and the settings button on hover. Click the name to switch vaults.'],
  ],
  Interface: [
    ['lowercase', 'Lowercase interface', 'Show menus, buttons and other labels in lowercase. Your notes, their titles and tabs stay as you wrote them.'],
  ],
  Editor: [
    ['quietHeadings', 'Hide the # of headings', 'Show a small H1, H2 or H3 beside the heading you are editing instead. Click it to change the heading.'],
    ['quietProperties', 'Properties behind a button', 'Show a small i in the corner of notes with properties, instead of listing them above the text. Click it to see and edit them.'],
    ['outline', 'Headings beside the note', 'Show a small bar for each heading at the right edge. Point at them for the list, and click a heading to go there.'],
    ['roundedEditor', 'Rounded editor', 'Round the left corners of the editor while the sidebar is open.'],
    ['separateTabs', 'Separate tabs', 'Show tabs as rounded labels instead of joined to the page.'],
    ['compactTop', 'No bar above notes', 'Move back and forward to the tab bar, and start the note higher.'],
    ['nearTop', 'Show tab buttons on hover', 'Show the new tab and tab list buttons only when the cursor is near the top.'],
    ['quietStatus', 'Minimal status bar', 'Show only the word count until you hover.'],
  ],
};

// The rest changes the desktop layout.
export const ON_MOBILE = new Set(['writingHints', 'hintsAlways', 'slashMenu', 'titles', 'firstLineAlways', 'blankNotes', 'templates', 'tagIcons', 'privateNotes', 'smartLists', 'tagList', 'capitalTags', 'otherFiles', 'cardImages', 'lowercase', 'quietHeadings', 'quietProperties']);
export const ON_PHONE = new Set(['phoneLayout', 'phoneBar']); // only there
export const isUsable = (key) => (ON_PHONE.has(key) ? Platform.isPhone : !Platform.isMobile || ON_MOBILE.has(key));
export const OFF_AT_FIRST = new Set(['lowercase', 'hintsAlways', 'foldArrows', 'firstLineAlways', 'roundedEditor']);
export const OPTION_LIST = Object.values(OPTIONS).flat();
export const optionClass = (key) => `litegral-no-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
