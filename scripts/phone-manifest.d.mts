export interface PhoneManifest {
  version: string;
  build: number;
  shell: number;
  files: { path: string; sha256: string; size: number }[];
}
export function phoneManifest(dir: string, pkg: { version: string; androidShell: number }, build: number): PhoneManifest;
