const test = require('node:test');
const assert = require('node:assert/strict');
const { profile, schedule } = require('../services/mastery');
const now = new Date('2026-05-01T20:00:00Z');
const base = { now, zone: 'Asia/Kolkata', schedules: [], checks: [], goal: 5 };
function row(id, score, at = now) {
  return { id, score, event: id, topic: 'Queues', videoId: 'a', at,
    front: 'Which leaves first?', back: 'First arrival', citation: { transcriptExcerpt: 'FIFO' } };
}

test('different histories prioritize different concepts and practice levels', () => {
  const student = (queues, stacks) => profile({ ...base, rows: [
    row('q',queues), { ...row('s',stacks), topic:'Stacks' }
  ] });
  assert.deepEqual(student(30,95).topics.map(t=>t.name), ['Queues','Stacks']);
  assert.deepEqual(student(95,70).topics.map(t=>t.name), ['Stacks','Queues']);
  assert.deepEqual(student(30,95).topics.map(t=>t.difficulty), ['easy','hard']);
  assert.equal(student(95,70).topics[0].difficulty, 'medium');
});

test('groups topic case variants within one source and weights sessions rather than question volume', () => {
  const rows = [row('1',0), {...row('2',100),topic:' queues ',event:'1'}, {...row('3',100),videoId:'b'}];
  const first = profile({...base,rows});
  assert.equal(first.topics.length,2);
  const weak = first.topics[0];
  assert.equal(weak.mastery,50);
  const next = profile({...base,rows,checks:[{_id:'c',topic:weak.id,card:'1',correct:true,completedAt:now}]});
  assert.equal(next.topics[0].mastery,70);
  assert.equal(next.topics[0].sessions,2);
  assert.equal(next.topics[0].difficulty,'medium');
  assert.equal(next.topics[0].focus,'1');
});

test('reviews do not change mastery and missing or revoked sources cannot supply progress', () => {
  const rows = [row('q',40)];
  const schedules = [{card:'q',reviews:[now],stage:1,version:1,due:new Date(+now+3600000)}];
  const learned = profile({...base,rows,schedules});
  assert.equal(learned.topics[0].due,0);
  assert.equal(learned.topics[0].mastery,40);
  assert.equal(learned.progress,2);
  const hidden = profile({...base,rows:[],schedules,checks:[{topic:learned.topics[0].id,card:'q',completedAt:now}]});
  assert.equal(hidden.progress,0);
  assert.equal(hidden.report.current.average,null);
});

test('weekly report honors local midnight, prior week and empty days', () => {
  const result = profile({...base,rows:[row('a',100),row('b',40,new Date('2026-05-01T18:29:00Z')),
    row('c',60,new Date(+now-7*86400000))]});
  assert.equal(result.today,'2026-05-02');
  assert.equal(result.progress,1);
  assert.equal(result.report.days.length,7);
  assert.equal(result.report.current.average,70);
  assert.equal(result.report.previous.average,60);
});

test('spaced review schedule grows to 30 days, then resets after missed recall', () => {
  [1,3,7,14,30,30].forEach((days,stage)=>{
    assert.equal(+schedule(stage,true,now).due,+now+days*86400000);
  });
  assert.deepEqual(schedule(4,false,now),{stage:0,due:new Date(+now+600000)});
});
