import YAML from 'yaml';

/**
 * Parse a content file, turning YAML's own error into one a non-programmer can act on:
 * which file, which line, what that line says, and the usual fix.
 */
export function parseYamlFile(text: string, file: string): unknown {
  try {
    return YAML.parse(text);
  } catch (err) {
    const e = err as { linePos?: { line: number; col: number }[]; message?: string };
    const line = e.linePos?.[0]?.line;
    const src = line ? text.split('\n')[line - 1] ?? '' : '';
    const tip = /:\s*$|: /.test(src.replace(/^\s*-?\s*[\w ]+:\s/, ''))
      ? 'This line has an extra colon. Remove it, or put the whole text after the first colon in "double quotes".'
      : /^\t/.test(src) ? 'This line is indented with a tab; use spaces, lined up with the lines above it.'
      : 'Check the indentation (spaces at the start) matches the lines around it, and put text with : # or quotes inside "double quotes".';
    throw new Error(`${file}${line ? ` line ${line}` : ''} could not be read.\n  That line: ${src.trim()}\n  Tip: ${tip}\n  (YAML said: ${String(e.message ?? err).split('\n')[0]})`);
  }
}
