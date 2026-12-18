// Copia o app web para www/, pasta usada pelo Capacitor,
// e gera o bundle do plugin de GPS nativo (esbuild).
const fs = require('fs');
const path = require('path');
fs.rmSync('www',{recursive:true,force:true});
fs.mkdirSync('www',{recursive:true});
fs.copyFileSync('index.html','www/index.html');
fs.cpSync('src','www/src',{recursive:true,filter: p => !p.startsWith(path.join('src','native'))});
require('esbuild').buildSync({
  entryPoints: ['src/native/capacitor-plugins.js'],
  outfile: 'www/src/js/capacitor-plugins.js',
  bundle: true, format: 'iife', target: 'es2017', minify: true, legalComments: 'none'
});
console.log('www/ pronto (com src/js/capacitor-plugins.js)');
