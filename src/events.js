// Saved keys start with litegral-style, the plugin's first name, so nothing saved is lost.
export const BLANK_NOTES = 'litegral-style:blank-notes'; // workspace event, and the key for saved paths

// Workspace event (file, title): the title a note is getting while it is being typed, or null once that is settled.
export const DRAFT_NAME = 'prose:draft-name';

export const BASES = 'prose:bases'; // workspace event: the bases, or which notes they hide, may have changed
export const NOTE_ORDER = 'prose:note-order'; // workspace event
export const LIST_HEADING = 'prose:list-heading'; // workspace event: the heading's name or icon may have changed
export const PINS = 'prose:pins'; // workspace event: a note was pinned or unpinned
export const PRIVATE_KEYS = 'prose:private-keys'; // workspace event: private notes were unlocked or locked
export const TAG_FILTER = 'prose:tag-filter'; // workspace event
