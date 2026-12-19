'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
test('analysis uses a local PDF parser without upstream viewer styles',()=>{
 const root=path.resolve(__dirname,'..'),html=fs.readFileSync(path.join(root,'src/index.html'),'utf8'),dom=new JSDOM(html);
 const styles=[...dom.window.document.querySelectorAll('link[rel="stylesheet"]')].map(e=>e.getAttribute('href'));
 assert(!styles.some(href=>href.includes('pdf_viewer.css')),'The upstream viewer includes unrelated sidebar and control styles');
 assert(!styles.includes('pdf-text-layer.css'));
 assert(html.includes('reading.js'));
 assert(!/pdf-pages|pdf-sheet|favorite-upload|favorite-read/.test(fs.readFileSync(path.join(root,'src/ui.js'),'utf8')));
 dom.window.close();
});
