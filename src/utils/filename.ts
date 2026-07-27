// Entry names inside a vault are chosen by whoever built it, and the person
// opening it has no way to preview them. Browsers already refuse to write
// outside the download directory, so the risk is disguise rather than escape:
// bidi overrides that make "3pm.exe" render as "exe.mp3", control characters
// that truncate what the save dialog shows, and leading dots that hide the
// file.
const UNSAFE_FILENAME_CHARS =
  // Control characters, then the bidi marks, embeddings, overrides and
  // isolates - the characters that let a name render as something it is not.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping them is the point
  /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g

export const sanitizeFilename = (name: string): string => {
  const cleaned = name
    .replace(UNSAFE_FILENAME_CHARS, '')
    .replace(/[/\\]/g, '_')
    // Trim before stripping dots: otherwise a leading space shields the dot
    // and " .bashrc" still saves as a hidden file.
    .trim()
    .replace(/^\.+/, '')
  return cleaned === '' ? 'download' : cleaned
}
