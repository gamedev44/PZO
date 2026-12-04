/** Deploy root: parent of src/ (works for /game.html locally and /PZO/ on GitHub Pages). */
const ROOT = new URL('../', import.meta.url);

export function assetUrl(relative) {
  const s = String(relative || '').replace(/^\//, '');
  return new URL(s, ROOT).href;
}

export function assetDir(relativeDir) {
  let d = String(relativeDir || '').replace(/^\//, '');
  if (d && !d.endsWith('/')) d += '/';
  return new URL(d, ROOT).href;
}