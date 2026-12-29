# Data for automatic tag icons

Prose picks an icon by comparing the meaning of a tag with the meaning of each icon's keywords. It does this offline, with these files.

- `icon-keywords.json`: icon names and their keywords, from Lucide.
- `word-vectors.txt`: one word per line.
- `word-vectors.bin`: a vector for each word, from potion-base-2M. First one float32 scale per word, then 64 int8 values per word.

The build compresses them into `main.js`. Sources and licenses are in [THIRD-PARTY-LICENSES.md](../THIRD-PARTY-LICENSES.md).
