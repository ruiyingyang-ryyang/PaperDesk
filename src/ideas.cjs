'use strict';
const {randomUUID} = require('node:crypto');

function validBody(body) {
  if (typeof body !== 'string' || !body.trim() || body.length > 20000) throw Error('INVALID_IDEA');
  return body.trim();
}
function saveIdea(ideas, {id, body}) {
  const text = validBody(body);
  const now = Date.now();
  if (!id) {
    const idea = {id: randomUUID(), body: text, createdAt: now, updatedAt: now};
    ideas.unshift(idea);
    return idea;
  }
  const current = ideas.find(idea => idea.id === id);
  if (!current) throw Error('NOT_FOUND');
  current.body = text;
  current.updatedAt = now;
  return current;
}
function importIdeas(current, incoming = []) {
  if (!Array.isArray(incoming)) throw Error('INVALID_BACKUP');
  const merged = new Map(current.map(item => [item.id, item]));
  for (const entry of incoming) {
    if (!entry || typeof entry.id !== 'string' || !entry.id || entry.id.length > 100 ||
        !Number.isSafeInteger(entry.createdAt) || !Number.isSafeInteger(entry.updatedAt)) throw Error('INVALID_BACKUP');
    const item = {id: entry.id, body: validBody(entry.body), createdAt: entry.createdAt, updatedAt: entry.updatedAt};
    if (!merged.has(item.id) || merged.get(item.id).updatedAt < item.updatedAt) merged.set(item.id, item);
  }
  return [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}
function deleteIdea(ideas, {id, confirm}) {
  if (confirm !== true) throw Error('DELETE_CONFIRM_REQUIRED');
  const index = ideas.findIndex(idea => idea.id === id);
  if (index !== -1) ideas.splice(index, 1);
}
module.exports = {saveIdea, importIdeas, deleteIdea};
