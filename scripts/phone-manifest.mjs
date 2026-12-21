/**
 * dist/phone.json : la liste des fichiers de l'interface, avec leur SHA-256. L'appli Android la lit sur le site pour se
 * mettre à jour (WebVersions.java, docs/ARCHITECTURE.md § 2.4) et dans ses propres fichiers pour savoir quelle version
 * elle contient. Lancé par `npm run build`.
 *
 * - `build` : date du commit, en secondes ; une version plus récente a un numéro plus grand ;
 * - `shell` : `androidShell` de package.json, les fonctions natives dont la page a besoin.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Pages du site sans utilité dans l'appli. */
const SITE_ONLY = new Set(['phone.json', 'confidentialite.html']);

export function phoneManifest(dir, { version, androidShell }, build) {
  const files = readdirSync(dir, { recursive: true })
    .map((f) => f.replaceAll('\\', '/'))
    .filter((f) => !SITE_ONLY.has(f) && statSync(join(dir, f)).isFile())
    .sort()
    .map((path) => {
      const data = readFileSync(join(dir, path));
      return { path, sha256: createHash('sha256').update(data).digest('hex'), size: data.length };
    });
  return { version, build, shell: androidShell, files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  const build = Number(execFileSync('git', ['log', '-1', '--format=%ct'], { encoding: 'utf8' }));
  const manifest = phoneManifest('dist', pkg, build);
  writeFileSync('dist/phone.json', JSON.stringify(manifest));
  console.log(`dist/phone.json : version ${manifest.version}, ${manifest.files.length} fichiers`);
}
