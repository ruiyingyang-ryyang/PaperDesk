'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../src/paper-filters.js');
const P = require('../src/providers.cjs');
const A = require('../src/arxiv.cjs');
const I = require('../src/ideas.cjs');
const C = require('../src/core.cjs');

const feed = `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:ax="http://arxiv.org/schemas/atom" xmlns:os="http://a9.com/-/spec/opensearch/1.1/">
<os:totalResults>1</os:totalResults><entry><id>http://arxiv.org/abs/2411.00001v1</id>
<title>Laser &amp; comb</title><summary>Abstract text</summary><author><name>Ada Lee</name>
<ax:affiliation>University A</ax:affiliation></author><published>2024-11-30T22:43:00Z</published>
<updated>2025-01-15T00:00:00Z</updated><category term="physics.optics"/><ax:doi>10.1000/example</ax:doi></entry></feed>`;

test('keyword groups verify title and paper keywords only and keep phrase boundaries across fields', () => {
  const paper = {title: 'Dual comb spectroscopy', keywords: ['laser'], abstract: 'needle', topics: ['needle']};
  assert.deepEqual(F.matchingGroups(paper, [['DUAL COMB'], ['Laser'], ['needle', 'spectroscopy laser']]), [0, 1]);
});
test('date range is inclusive, validates calendar dates and does not invent precision', () => {
  const range = F.validateRange({from:'2024-02-29', to:'2024-03-01'});
  for (const publicationDate of ['2024-02-29','2024-03-01']) assert(F.withinDates({publicationDate},range));
  assert(!F.withinDates({publicationDate:'2024-03-02'},range));
  assert(!F.withinDates({publicationMonth:'2024-02'},range));
  assert.throws(()=>F.validateRange({from:'2023-02-29'}));
  assert.throws(()=>F.validateRange({from:'2024-03-01',to:'2024-02-29'}));
});
test('arXiv preserves Unicode, DOI, affiliation, topic, PDF link and submission date', () => {
  const {papers:[paper],total} = A.parseFeed(feed);
  assert.equal(total,1);assert.equal(paper.title,'Laser & comb');assert.equal(paper.publicationDate,'2024-11-30');
  assert.equal(paper.doi,'10.1000/example');assert.deepEqual(paper.keywords,[]);assert.deepEqual(paper.topics,['physics.optics']);
  assert.match(paper.pdf,/^https:\/\/arxiv.org\/pdf\//);
  assert(P.matchesAuthor(paper,{name:'Other Author; Ada Lee',school:'Other University; University A',role:'first'}));
  assert.throws(()=>A.parseFeed('<html/>'));
});
test('arXiv works without a Scholar key and receives the selected phrase and publication dates', async () => {
  const papers=[], settings={groups:[[],['dual comb'],[]],maxPages:1,dateRange:{from:'2024-11-01',to:'2024-11-30'}};
  const stats=await P.searchSources(settings,'',null,{onPaper:p=>papers.push(p),onProgress:()=>{},fetcher:async url=>{
    assert.equal(url.hostname,'export.arxiv.org');
    assert.equal(url.searchParams.get('search_query'),'ti:"dual comb" AND submittedDate:[202411010000 TO 202411302359]');
    return new Response(feed);
  }});
  assert.equal(papers.length,1);assert.deepEqual(stats.sourceErrors,[]);
});

test('arXiv author searches retain and mark papers when the requested role cannot be verified', async () => {
  const query={name:'Ada Lee',school:'University A',role:'corresponding'},papers=[];
  const xml=`<feed xmlns="http://www.w3.org/2005/Atom" xmlns:os="http://a9.com/-/spec/opensearch/1.1/"><os:totalResults>1</os:totalResults><entry><id>http://arxiv.org/abs/2411.00002v1</id><published>2024-11-01T12:00:00Z</published><title>Author role unknown</title><author><name>Ada Lee</name></author><summary>Abstract.</summary></entry></feed>`;
  const stats=await P.searchSources({groups:[],journals:[],maxPages:1,yearFrom:null,yearTo:null,monthFrom:'',monthTo:'',dateRange:{}},'',query,{onProgress:()=>{},onPaper:paper=>{P.recordAuthorVerification(paper,query);papers.push(paper);},fetcher:async raw=>{const url=new URL(raw);if(url.hostname==='api.openalex.org')return new Response(JSON.stringify({results:[]}),{status:200});assert.equal(url.hostname,'export.arxiv.org');assert.match(url.searchParams.get('search_query'),/^au:/);return new Response(xml,{status:200});}});
  assert.equal(stats.finished,1);assert.equal(papers.length,1);assert.equal(papers[0].title,'Author role unknown');assert.equal(papers[0].authorVerification[0].status,'unconfirmed');
});
test('a failed source is reported while usable results from the other source survive',async()=>{
  const papers=[], settings={...C.defaults().settings,groups:[['laser'],[],[]],maxPages:1};
  const stats=await P.searchSources(settings,'test-only',null,{onPaper:p=>papers.push(p),onProgress:()=>{},fetcher:async url=>
    url.hostname==='serpapi.com'?new Response('{"organic_results":[{"title":"Laser paper"}]}'):new Response('',{status:503})});
  assert.equal(papers[0].title,'Laser paper');assert.match(stats.sourceErrors.join(),/arXiv.*503/);
});
test('ideas support editing, backup merge, repeated import and old backups',()=>{
  const data=C.defaults(),idea=I.saveIdea(data.ideas,{body:'first'});
  I.saveIdea(data.ideas,{id:idea.id,body:'revised'});assert.equal(data.ideas.length,1);
  const copy=I.importIdeas([],JSON.parse(JSON.stringify(data.ideas)));
  assert.equal(copy[0].body,'revised');assert.deepEqual(I.importIdeas(copy,data.ideas),copy);
  assert.deepEqual(I.importIdeas(copy,undefined),copy);assert.throws(()=>I.saveIdea(copy,{body:' '}));
});
