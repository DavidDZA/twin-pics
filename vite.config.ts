import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  // Adresses relatives : les mêmes fichiers servent au site (/twin-pics/), à l'appli PC (app://) et à l'appli Android.
  base: './',
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(version) },
  plugins: [react()],
  worker: { format: 'es' },
  // onnxruntime-web (modèle des photos similaires) se charge lui-même : ne pas le pré-empaqueter en développement.
  optimizeDeps: { exclude: ['@huggingface/transformers'] },
});
