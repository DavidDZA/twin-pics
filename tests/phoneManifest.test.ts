/** La liste des fichiers que l'appli Android lit pour se mettre à jour (scripts/phone-manifest.mjs). */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { phoneManifest } from '../scripts/phone-manifest.mjs';

it('liste triée des fichiers utiles à l’appli, avec leur SHA-256', () => {
  const dir = mkdtempSync(join(tmpdir(), 'twin-pics-'));
  try {
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), 'abc');
    writeFileSync(join(dir, 'assets', 'index-1.js'), '');
    // La liste elle-même et les pages du site seul n'y sont pas.
    writeFileSync(join(dir, 'phone.json'), '{}');
    writeFileSync(join(dir, 'confidentialite.html'), 'x');
    expect(phoneManifest(dir, { version: '0.15.0', androidShell: 1 }, 1_797_000_000)).toEqual({
      version: '0.15.0',
      build: 1_797_000_000,
      shell: 1,
      files: [
        { path: 'assets/index-1.js', sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', size: 0 },
        { path: 'index.html', sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', size: 3 },
      ],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
