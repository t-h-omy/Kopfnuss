import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {grades, normalizeProfile, topics} from '../logic/curriculum.js';

const db = new Map();
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem:key=>db.get(key) ?? null,
  setItem:(key,value)=>db.set(key,value)
}});
globalThis.fetch = async url => new Response(await readFile(url));
const storage = await import('../logic/storageManager.js');
const game = await import('../logic/challengeGenerator.js');

assert.equal(normalizeProfile({grade:14,topics:['five']}),null);
assert.equal(normalizeProfile({grade:1,topics:['dot']}),null);
assert.equal(normalizeProfile({grade:7,topics:[]}),null);
let checked = 0;
for (let grade=1; grade<=13; grade++) {
  for (const id of grades[grade].flat()) {
    assert.ok(topics[id]);
    storage.saveLearningProfile({grade,topics:[id]});
    for(let i=0;i<10;i++) {
      const daily = game.generateDailyChallenges();
      assert.equal(daily.length,5);
      for(const round of [...daily,game.regenerateZeitChallenge(),game.regenerateKopfnussChallenge()]) {
        assert.ok(round.tasks.length);
        for(const t of round.tasks) {
          assert.equal(t.metadata.operation,id);
          assert.ok(Number.isInteger(t.answer) && t.answer>=0);
          assert.ok(!/undefined|NaN/.test(t.question));
          if(grade===1) assert.ok(t.answer<=20);
          if(id==='five') assert.ok(t.answer<=5 && t.question.includes('+'));
          checked++;
        }
      }
    }
  }
}
const daily=game.generateDailyChallenges();
daily[0].state='completed';
daily[1].state='available';
storage.saveChallenges(daily);
storage.saveLearningProfile({grade:1,topics:['five']});
game.syncLearningProfile();
const updated=storage.loadChallenges();
assert.deepEqual(updated[0],daily[0]);
assert.equal(updated[1].state,'available');
for(const c of [...updated.slice(1),storage.loadKopfnussChallenge()]) {
  assert.ok(c.tasks.every(t=>t.metadata.operation==='five'));
}
game.syncLearningProfile();
assert.deepEqual(storage.loadChallenges(),updated);
console.log(checked,'tasks checked. Migration OK.');
