'use strict';
// Stage the browser distribution only. PDF parsing never loads a script from a CDN.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const version = '5.6.205';
const vendor = path.join(root, 'assets/vendor/pdfjs');
const cache = path.join(root, 'tmp/pdfjs-' + version);
const source = process.env.PAPERDESK_PDFJS_DIR || path.join(cache, 'node_modules/pdfjs-dist');
const hashes = {
  'pdf.min.mjs': '2221020ea508479dcc1221f36f2731656339230097c69ba1f78802832c0ad685',
  'pdf.worker.min.mjs': '51a2fd1ea47f1a9b0814e65e0c336c739c54957795ee774e8f93cb81e8028dd1'
};
function check(dir) {
  for (const [name, expected] of Object.entries(hashes)) {
    if (crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex') !== expected)
      throw Error('Unexpected PDF.js content: ' + name);
  }
}
if (!process.env.PAPERDESK_PDFJS_DIR && fs.existsSync(path.join(vendor,'pdf.worker.min.mjs')) && fs.existsSync(path.join(vendor,'cmaps'))) {
  check(vendor);
} else {
  if (!fs.existsSync(path.join(source, 'package.json'))) {
    fs.mkdirSync(cache, {recursive:true});
    if (!process.env.npm_execpath) throw Error('Use npm run build:pdf or specify PAPERDESK_PDFJS_DIR');
    execFileSync(process.execPath, [process.env.npm_execpath, 'install', '--prefix', cache, '--no-save',
      '--ignore-scripts', '--no-audit', '--no-fund', '--omit=optional', 'pdfjs-dist@'+version], {stdio:'inherit'});
  }
  if (require(path.join(source,'package.json')).version !== version) throw Error('PDF.js version mismatch');
  check(path.join(source,'build'));
  fs.mkdirSync(vendor, {recursive:true});
  for (const file of [...Object.keys(hashes).map(f=>'build/'+f),'LICENSE','cmaps','standard_fonts','wasm','iccs'])
    fs.cpSync(path.join(source,file),path.join(vendor,path.basename(file)),{recursive:true});
}
console.log('PDF.js '+version+' ready');
