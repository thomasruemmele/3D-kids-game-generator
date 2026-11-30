// Vorhandenen Spiel-Ordner (z. B. ein geklontes Spiel-Repo) im Generator anzeigen: npm run verknuepfen -- ~/github/mein-spiel
import './lib/umgebung.js';
import { verknuepfen } from './lib/projekte.js';

const pfad = process.argv[2];
if (!pfad) {
  console.log('Aufruf: npm run verknuepfen -- <Pfad zum Spiel-Ordner>');
  process.exit(1);
}
try {
  const p = await verknuepfen(pfad);
  console.log(`Verknüpft: projekte/${p.slug} -> ${p.ordner || pfad}`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
