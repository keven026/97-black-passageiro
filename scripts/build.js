// Copia o app web para www/, pasta usada pelo Capacitor.
const fs = require('fs');
fs.rmSync('www',{recursive:true,force:true});
fs.mkdirSync('www',{recursive:true});
fs.copyFileSync('index.html','www/index.html');
fs.cpSync('src','www/src',{recursive:true});
console.log('www/ pronto');
