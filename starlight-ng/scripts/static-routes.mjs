import { copyFile, mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// GitHub Pages serves 404.html with a 404 even when the client router succeeds.
// Materialize known entry points only for the project-site base path.
const root = 'dist/starlight-ng';
const entry = join(root, 'index.html');
const html = await readFile(entry, 'utf8');
const routes = [
  'login',
  'registration',
  'recovery',
  'change-password',
  'explore',
  'my-posts',
  'bookmarks',
  'new-post',
  'search',
  'communities',
  'update-profile',
  'homepage',
  'homepage-posts',
];

if (html.includes('/Starlight-Blogging-Website/')) {
  for (const route of routes) {
    const directory = join(root, route);
    await mkdir(directory, { recursive: true });
    await copyFile(entry, join(directory, 'index.html'));
  }
}
