// Registra o deep link black97://auth/callback (emails do Supabase: confirmação e nova senha)
// na MainActivity do AndroidManifest gerado por `npx cap add android`. Idempotente; roda no GitHub Actions.
// Não remove nada: só acrescenta um <intent-filter> próprio dentro da activity principal.
const fs = require('fs');
const file = 'android/app/src/main/AndroidManifest.xml';
const SCHEME = 'black97', HOST = 'auth', PATH = '/callback';
let xml = fs.readFileSync(file, 'utf8');
const has = () => new RegExp(`android:scheme="${SCHEME}"`).test(xml);
if (!has()) {
  const filter = [
    '            <intent-filter>',
    '                <action android:name="android.intent.action.VIEW" />',
    '                <category android:name="android.intent.category.DEFAULT" />',
    '                <category android:name="android.intent.category.BROWSABLE" />',
    `                <data android:scheme="${SCHEME}" android:host="${HOST}" android:path="${PATH}" />`,
    '            </intent-filter>'].join('\n');
  const m = xml.match(/<activity\b[^>]*android:name="\.MainActivity"[\s\S]*?<\/activity>/);
  if (!m) { console.error('MainActivity não encontrada no manifesto'); process.exit(1); }
  xml = xml.replace(m[0], m[0].replace(/(\s*)<\/activity>$/, `\n${filter}$1</activity>`));
  fs.writeFileSync(file, xml);
}
const act = (xml.match(/<activity\b[^>]*android:name="\.MainActivity"[\s\S]*?<\/activity>/) || [''])[0];
if (!has() || !act.includes(`android:scheme="${SCHEME}"`) || !act.includes('android.intent.category.LAUNCHER')) { console.error('Deep link não registrado corretamente'); process.exit(1); }
if (!/android:launchMode="singleTask"/.test(act)) console.warn('Aviso: MainActivity sem launchMode="singleTask" (o link pode abrir outra instância)');
console.log(`Deep link OK: ${SCHEME}://${HOST}${PATH}`);
