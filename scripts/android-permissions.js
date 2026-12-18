// Garante as permissões de localização (primeiro plano) no AndroidManifest
// gerado por `npx cap add android`. Idempotente; roda no GitHub Actions.
const fs = require('fs');
const file = 'android/app/src/main/AndroidManifest.xml';
const perms = ['android.permission.ACCESS_COARSE_LOCATION', 'android.permission.ACCESS_FINE_LOCATION'];
let xml = fs.readFileSync(file, 'utf8');
const missing = perms.filter(p => !xml.includes(`android:name="${p}"`));
if (missing.length) {
  const lines = missing.map(p => `    <uses-permission android:name="${p}" />`).join('\n');
  xml = xml.replace(/<\/manifest>\s*$/, `${lines}\n</manifest>\n`);
  fs.writeFileSync(file, xml);
}
perms.forEach(p => { if (!xml.includes(`android:name="${p}"`)) { console.error('Faltando: ' + p); process.exit(1); } });
console.log('Permissões de localização OK' + (missing.length ? ' (adicionadas: ' + missing.join(', ') + ')' : ''));
