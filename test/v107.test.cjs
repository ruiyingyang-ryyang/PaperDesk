'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const C=require('../src/core.cjs'),P=require('../src/providers.cjs'),A=require('../src/arxiv.cjs');
const Reading=require('../src/reading.cjs');
const query={
  name:'Zijian Wang & Ming Yan; Yangyang Wan; Zongyin Yang',
  school:'East China Normal University & East China Normal University; Shanghai Jiao Tong University; Zhejiang University',
  role:'either'
};
const people=C.authorGroups(query).flat();
const config={groups:[[],[],[]],journals:[],maxPages:1};
const ok=data=>new Response(JSON.stringify(data),{status:200});
const work=(title,ids)=>({display_name:title,doi:'https://doi.org/10.1234/'+title,authorships:ids.map((i,pos)=>({
  author:{id:'https://openalex.org/A'+i,display_name:people[i].name},author_position:pos?'last':'first',
  is_corresponding:pos===ids.length-1,institutions:[{display_name:people[i].school}]
}))});
const items=[work('shared',[0,1]),work('solo',[0]),work('second',[2]),work('third',[3])];
function fake(fail=false){
  return async raw=>{
    const url=new URL(raw);
    if(url.pathname==='/authors'){
      const i=people.findIndex(a=>a.name===url.searchParams.get('search'));
      if(fail&&i===0)return ok({results:[]});
      return ok({results:[{id:'https://openalex.org/A'+i,display_name:people[i].name,last_known_institutions:[{display_name:people[i].school}]}]});
    }
    const i=Number(url.searchParams.get('filter').split(':').at(-1).slice(1));
    return ok({meta:{count:2},results:items.filter(p=>p.authorships.some(a=>a.author.id.endsWith('A'+i)))});
  };
}
test('three groups keep institutions paired, intersect coauthors and retain later groups',async()=>{
  const got=[],progress=[];
  const stats=await P.searchAuthors(config,'',query,{fetcher:fake(),onProgress:p=>progress.push(p.author),onPaper:p=>got.push(p)});
  assert.equal(stats.queries,4);assert.deepEqual(got.map(p=>p.title),['shared','second','third']);
  assert.deepEqual([...new Set(progress)].sort(),[1,2,3]);
  assert.deepEqual(got.map(p=>p.authorVerification.length),[2,1,1]);
  assert(got.every(p=>p.authorVerification.every(v=>v.status==='confirmed')));
  assert(!C.matchesAuthor(P.fromOpenAlex(items[1]),query));
  assert.throws(()=>C.authorGroups({...query,school:'A & B; C & D'}),/INVALID_AUTHOR_SEARCH/);
  assert.throws(()=>C.authorGroups({...query,name:'One & ; Two; Three'}),/INVALID_AUTHOR_SEARCH/);
});
test('an unavailable source for one group does not prevent the other searches',async()=>{
  const papers=[];
  const stats=await P.searchAuthors(config,'',query,{fetcher:fake(true),onPaper:p=>papers.push(p)});
  assert.deepEqual(papers.map(p=>p.title),['second','third']);
  assert.match(stats.sourceErrors.join(),/Group 1/);
});
test('arXiv unions the same three groups without admitting one coauthor alone',async()=>{
  const got=[];
  const fetcher=async raw=>{
    const search=new URL(raw).searchParams.get('search_query');
    const who=people.find(p=>search.includes(p.name.toLowerCase()));
    const entries=items.filter(p=>p.authorships.some(a=>a.author.display_name===who.name));
    return new Response('<feed xmlns="http://www.w3.org/2005/Atom">'+entries.map(p=>
      '<entry><title>'+p.display_name+'</title><id>https://arxiv.org/abs/'+p.display_name+'</id>'+
      p.authorships.map(a=>'<author><name>'+a.author.display_name+'</name></author>').join('')+'</entry>').join('')+'</feed>');
  };
  await A.searchArxiv(config,query,{fetcher,onPaper:p=>got.push(p.title)});
  assert.deepEqual(got,['shared','second','third']);
});
test('large batches round-trip without a name, group or total character cap',()=>{
  const authors=Array.from({length:250},(_,i)=>'Researcher Number '+i);
  const authorName=authors.join('; '),authorSchool=authors.map(()=>query.school.split(' & ')[0]).join('; ');
  const s=C.validateSettings({...config,authorName,authorSchool});
  assert.equal(s.authorName,authorName);assert.equal(s.authorSchool,authorSchool);
  assert.equal(C.authorGroups({name:authors.join(' & '),school:authorSchool.replaceAll(';','&')})[0].length,250);
  const p=C.normalizePaper({title:'Test',authorSearches:[{name:authorName,school:authorSchool}]});
  assert.equal(p.authorSearches[0].school,authorSchool);
});
test('reset retains saved criteria, keys, local PDFs and ideas and cannot restore reports from backup',()=>{
  const dir=require('../scripts/test-paths.cjs').profile(path.join(__dirname,'..'),'v107-reset-');
  try{
    const store=new C.Store(dir);
    const criteria={groups:[['EO comb'],['laser'],[]],journals:['Science'],groupNames:['a','b','c'],maxPages:13,
      authorName:query.name,authorSchool:query.school,authorRole:'first',yearFrom:2020,yearTo:2026,monthFrom:'2020-01',monthTo:'2026-04',aiProvider:'gpt',gptModel:'gpt-4.1'};
    Object.assign(store.data.settings,criteria,{scheduleEnabled:true,weekly:{groups:[['retired']]}});
    store.data.papers=[{title:'keep on upgrade',weeklyRuns:['a'],starred:true}];
    store.data.ideas=[{body:'idea'}];store.data.favoritePapers=[{id:'pdf'}];store.data.secrets={gpt:'cipher'};
    store.data.readings=[{plain:'not retained'}];store.save();
    const upgraded=new C.Store(dir);assert(upgraded.retireTask);assert(upgraded.data.papers[0].starred);
    assert(!('weekly' in upgraded.data.settings));assert(!('weeklyRuns' in upgraded.data.papers[0]));
    upgraded.resetPreservingAPI();const restored=new C.Store(dir);
    for(const [k,v] of Object.entries(criteria))assert.deepEqual(restored.data.settings[k],v);
    assert.equal(restored.data.secrets.gpt,'cipher');assert.equal(restored.data.ideas[0].body,'idea');
    assert.equal(restored.data.favoritePapers[0].id,'pdf');assert.equal(restored.data.readings.length,0);
    assert(!fs.readFileSync(restored.file+'.bak','utf8').includes('not retained'));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('text, images and long PDFs retain page evidence across all three explanations',async()=>{
  const requests=[],steps=[];
  const input={title:'Study',pages:[{text:'p1 '+ 'x'.repeat(25000)},{text:'last page',image:'data:image/jpeg;base64,AAAA'}]};
  const record=await Reading.analyze(input,{provider:'gpt',model:'gpt-4.1',complete:async m=>{
    requests.push(m);return 'note '+requests.length;
  },onProgress:p=>steps.push(p.stage)});
  assert.deepEqual(steps,['experiments','experiments','experiments','index','overview','plain','technical']);
  assert.match(requests[0][0].content,/器材型号/);assert.match(JSON.stringify(requests[2]),/last page/);
  assert.match(JSON.stringify(requests[2]),/image_url/);
  assert.match(record.experiments,/note 1/);assert.match(record.experiments,/note 2/);
  assert.equal(record.overview,'note 5');assert.equal(record.plain,'note 6');assert.equal(record.technical,'note 7');
  assert(!JSON.stringify(record).includes('base64'));assert.equal(Reading.restore([record],[record]).length,1);
  await assert.rejects(Reading.analyze(input,{provider:'deepseek'}),/PDF_VISION_REQUIRED/);
  await assert.rejects(Reading.analyze({title:'scan',pages:[{text:''}]},{provider:'deepseek'}),/PDF_VISION_REQUIRED/);
});
test('cancelled analysis never becomes a completed report',async()=>{
  const controller=new AbortController();
  await assert.rejects(Reading.analyze({title:'Test',pages:[{text:'one'}]},{provider:'deepseek',signal:controller.signal,complete:async()=>{
    controller.abort();return 'unfinished';
  }}),{name:'AbortError'});
});
