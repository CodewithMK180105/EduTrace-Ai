const test = require('node:test');
const assert = require('node:assert/strict');
const { displayTitle } = require('../services/videoTitle');

test('Legacy captions become contextual labels, published titles and PDF names stay intact', () => {
  const first = 'Hello everyone, welcome back';
  const item = { title: first, transcript: { segments: [{ text:first }, { text:'Redis caching with Redis' }] } };
  assert.equal(displayTitle(item), 'Lecture · Redis');
  item.summary = { keyTopics: [{ topic:'Cache invalidation' }] };
  assert.equal(displayTitle(item),'Cache invalidation');
  assert.equal(displayTitle({...item, playerTitle:true}),first);
  assert.equal(displayTitle({...item, sourceType:'pdf'}),first);
  assert.equal(displayTitle({...item, title:'Redis in production'}),'Redis in production');
});
