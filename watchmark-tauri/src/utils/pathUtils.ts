export function formatWindowsPath(path: string): string {
  if (!path) return path;

  // Aggressively replace all forward slashes with backslashes
  let formatted = path.replace(/\//g, '\\');

  // Reduce sequences of more than two backslashes to one. Preserve the first two backslashes
  // for network paths.

  if (formatted.startsWith('\\\\')) {
    // Network path: preserve the first two backslashes, normalize the rest
    const prefix = '\\\\';
    const rest = formatted.substring(2).replace(/\\+/g, '\\');
    return prefix + rest;
  } else {
    // Local path: reduce all consecutive backslashes to a single backslash
    return formatted.replace(/\\+/g, '\\');
  }
}
