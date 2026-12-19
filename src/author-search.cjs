'use strict';
const C = require('./core.cjs');

// Intersect independent evidence for every coauthor, then union alternative groups.
// Only a bounded number of source requests is in flight. No groups are truncated.
async function searchGroups(query,options,lookup,{parallel=3,identity=p=>p.doi||p.id}={}) {
  const groups=C.authorGroups(query);
  if(!groups.length)throw Error('INVALID_AUTHOR_SEARCH');
  const total={queries:0,pages:0,received:0,capped:[],finished:0,rejected:0,sourceErrors:[]};
  const delivered=new Set();
  const signal=options.signal;
  async function collect(group,index) {
    let common;
    const criteria={name:group.map(x=>x.name).join(' & '),school:group.map(x=>x.school).join(' & '),role:group[0].role};
    for(const [j,pair] of group.entries()){
      signal?.throwIfAborted();
      const found=new Map();
      const stats=await lookup(pair,{
        ...options,
        onProgress:p=>options.onProgress?.({...p,author:index+1,authors:groups.length,coauthor:j+1,coauthors:group.length}),
        onPaper:p=>{const id=identity(p);if(id&&(!common||common.has(id)))found.set(id,p);}
      });
      for(const k of ['queries','pages','finished','rejected'])total[k]+=stats[k]||0;
      total.capped.push(...stats.capped);
      common=found;
    }
    return {common,criteria};
  }
  for(let i=0;i<groups.length;i+=parallel){
    const batch=await Promise.allSettled(groups.slice(i,i+parallel).map((g,j)=>collect(g,i+j)));
    signal?.throwIfAborted();
    for(const [j,outcome] of batch.entries()){
      if(outcome.status==='rejected'){
        total.sourceErrors.push('Group '+(i+j+1)+' · '+outcome.reason.message);
        continue;
      }
      const {common,criteria}=outcome.value;
      for(const [id,paper] of common){
        signal?.throwIfAborted();
        if(delivered.has(id))continue;
        if(!C.matchesAuthor(paper,criteria)){total.rejected++;continue;}
        delivered.add(id);
        paper.authorSearches=[query];
        paper.authorVerification=[];
        C.recordAuthorVerification(paper,criteria);
        await options.onPaper(paper,criteria);
        total.received++;
      }
    }
  }
  if(total.sourceErrors.length===groups.length)throw Error(total.sourceErrors.join(' / '));
  return total;
}
module.exports={searchGroups};
