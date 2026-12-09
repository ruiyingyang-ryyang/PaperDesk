'use strict';
const sax = require('../assets/vendor/sax/sax.js');
const {setTimeout: sleep} = require('node:timers/promises');
const C = require('./core.cjs');
const F = require('./features.cjs');
const atom = 'http://www.w3.org/2005/Atom';
const arxiv = 'http://arxiv.org/schemas/atom';
const opensearch = 'http://a9.com/-/spec/opensearch/1.1/';
let lastRequest = 0;

function parseFeed(xml) {
  const parser = sax.parser(true, {xmlns: true});
  const stack = [], papers = [];
  let entry, author, total = null, feed = false;
  parser.ondoctype = () => { throw Error('INVALID_RESPONSE'); };
  parser.onopentag = node => {
    const {uri, local} = node;
    const attr = name => node.attributes[name]?.value;
    stack.push({uri, local, text: ''});
    if (stack.length === 1) feed = uri === atom && local === 'feed';
    if (uri !== atom) return;
    if (local === 'entry') entry = {authors: [], authorDetails: [], topics: [], sources: ['arXiv'], journal: 'arXiv', metadataStatus: 'checked'};
    if (!entry) return;
    if (local === 'author') author = {name: '', affiliations: []};
    if (local === 'category' && attr('term')) entry.topics.push(attr('term'));
    if (local === 'link' && attr('title') === 'pdf') entry.pdf = attr('href');
  };
  parser.ontext = parser.oncdata = value => { if (stack.length) stack.at(-1).text += value; };
  parser.onclosetag = () => {
    const {uri, local, text} = stack.pop();
    const value = text.trim();
    if (uri === opensearch && local === 'totalResults' && /^\d+$/.test(value)) total = Number(value);
    if (!entry) return;
    if (uri === arxiv && local === 'affiliation' && author) author.affiliations.push(value);
    if (uri === arxiv && local === 'doi') entry.doi = value;
    if (uri !== atom) return;
    if (author && local === 'name') author.name = value;
    if (local === 'author') {
      entry.authors.push({name: author.name, first: entry.authors.length === 0, evidence: 'arXiv author order'});
      entry.authorDetails.push(author);
      author = null;
    }
    if (local === 'title') entry.title = value;
    if (local === 'id') entry.url = value.replace(/^http:\/\/arxiv\.org\//, 'https://arxiv.org/');
    if (local === 'summary') entry.abstract = value;
    if (local === 'published') {
      entry.publicationDate = F.dateOnly(value);
      entry.year = entry.publicationDate.slice(0, 4);
    }
    if (local === 'entry') {
      if (!entry.title || !/^https?:\/\/arxiv\.org\/abs\//i.test(entry.url || '')) throw Error('INVALID_RESPONSE');
      entry.pdf ||= entry.url.replace('/abs/', '/pdf/');
      papers.push(C.normalizePaper(entry));
      entry = null;
    }
  };
  parser.write(xml).close();
  if (!feed) throw Error('INVALID_RESPONSE');
  return {papers, total};
}

async function fetchPage(url, signal, fetcher) {
  if (fetcher === fetch) {
    await sleep(Math.max(0, lastRequest + 3100 - Date.now()), undefined, {signal});
    lastRequest = Date.now();
  }
  const timeout = AbortSignal.timeout(25000);
  const response = await fetcher(url, {signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: {Accept: 'application/atom+xml', 'User-Agent': 'PaperDesk/1.0.6 (research desktop)'}});
  if (!response.ok) throw Error('HTTP_' + response.status);
  return parseFeed(await response.text());
}

async function searchArxiv(settings, author, {signal, onProgress, onPaper, fetcher = fetch}) {
  const authorGroups=author?C.authorGroups(author):null;
  if(authorGroups?.some(group=>group.length>1)){
    const combined={queries:0,pages:0,received:0,finished:0,capped:[]};
    for(let i=0;i<authorGroups.length;i++){
      const group=authorGroups[i],results=new Map();
      for(let j=0;j<group.length;j++){
        const pair=group[j],found=new Map(),stats=await searchArxiv(settings,{...pair},{signal,fetcher,onProgress:p=>onProgress({...p,author:i+1,authors:authorGroups.length,coauthor:j+1,coauthors:group.length}),onPaper:async p=>{if(p.url)found.set(p.url,p);}});
        for(const key of ['queries','pages','finished'])combined[key]+=stats[key]||0;combined.capped.push(...stats.capped);
        if(j===0){for(const [id,p]of found)results.set(id,p);}else for(const id of results.keys())if(!found.has(id))results.delete(id);
      }
      for(const p of results.values())if(C.matchesAuthor(p,{name:group.map(x=>x.name).join(' & '),school:group.map(x=>x.school).join(' & '),role:author.role})){p.authorSearches=[author];C.recordAuthorVerification(p,{name:group.map(x=>x.name).join(' & '),school:group.map(x=>x.school).join(' & '),role:author.role});await onPaper(p);combined.received++;}
    }
    return combined;
  }
  const phrases = author ? C.authorPairs(author).map(pair => pair.name) : settings.groups.flat();
  const quote = value => '"' + value.replace(/["\\]/g, ' ').trim() + '"';
  const tasks = [...new Set(phrases.map(value => value.normalize('NFKC').trim().toLowerCase()))];
  const stats = {queries: tasks.length, pages: 0, received: 0, finished: 0, capped: []};
  const bounds = F.monthBounds(settings);
  let from = settings.dateRange?.from || bounds.start, to = settings.dateRange?.to || bounds.end;
  if (settings.publicationWindow) {
    from = settings.publicationWindow.start;
    to = new Date(Date.parse(settings.publicationWindow.end) - 86400000).toISOString().slice(0,10);
  }
  const seen = new Set();
  for (const [index, term] of tasks.entries()) {
    let query = (author ? 'au:' : 'ti:') + quote(term);
    if (from || to) query += ' AND submittedDate:[' + (from || '1900-01-01').replaceAll('-', '') + '0000 TO ' + (to || '9999-12-31').replaceAll('-', '') + '2359]';
    for (let page = 0; page < settings.maxPages; page++) {
      signal?.throwIfAborted();
      const url = new URL('https://export.arxiv.org/api/query');
      url.search = new URLSearchParams({search_query: query, start: String(page * 50), max_results: '50', sortBy: 'submittedDate', sortOrder: 'descending'});
      onProgress({phase: 'search', query: index + 1, total: tasks.length, page: page + 1});
      const {papers, total} = await fetchPage(url, signal, fetcher);
      stats.pages++;
      for (const p of papers) {
        if (seen.has(p.url)) continue;
        seen.add(p.url);
        if(author&&!C.matchesAuthor(p,author))continue;
        await onPaper(p);
        stats.received++;
      }
      if (papers.length < 50 || (total !== null && (page + 1) * 50 >= total)) break;
      if (page + 1 === settings.maxPages) stats.capped.push({query, reason: 'page_limit'});
    }
    stats.finished++;
  }
  return stats;
}
module.exports = {parseFeed, searchArxiv};
