const assert = require('node:assert/strict');
const { test } = require('node:test');
const axios = require('axios');
const imagekit = require('../services/imagekit');

test('legacy ImageKit settings cannot enable the provider', async () => {
  process.env.IMAGEKIT_PRIVATE_KEY = 'ignored';
  delete process.env.EDUTRACE_IMAGEKIT_PRIVATE_KEY;
  await assert.rejects(imagekit.upload('example', Buffer.from('fixture')), /configuration/);
});

test('private upload requests confirmation, signed download stays server-side, and delete uses file ID', async t => {
  process.env.EDUTRACE_IMAGEKIT_PRIVATE_KEY = 'private_fixture';
  process.env.EDUTRACE_IMAGEKIT_URL_ENDPOINT = 'https://ik.imagekit.io/test';
  const filePath = '/edutrace/materials/fixture.pdf';
  const bytes = Buffer.from('%PDF-fixture');
  const requests = [];
  let isPrivateFile = true;
  t.mock.method(global, 'fetch', async (url, init) => {
    if (!init) return new Response('');
    requests.push({ url: String(url), init });
    if (init.method === 'DELETE') return new Response(null, { status: 204 });
    return Response.json({ fileId: 'temporary', filePath, isPrivateFile });
  });
  const file = await imagekit.upload('fixture', bytes);
  assert.equal(file.filePath, filePath);
  assert.equal(requests[0].init.body.get('isPrivateFile'), 'true');
  t.mock.method(axios, 'get', async url => {
    const signed = new URL(url);
    assert.equal(signed.hostname, 'ik.imagekit.io');
    assert.ok(signed.searchParams.get('ik-s'));
    assert.ok(signed.searchParams.get('ik-t'));
    return { data: bytes };
  });
  assert.deepEqual(await imagekit.download(filePath), bytes);
  await imagekit.remove(file.fileId);
  assert.equal(requests[1].init.method, 'DELETE');
  assert.ok(requests[1].url.endsWith('/temporary'));
  isPrivateFile = false;
  await assert.rejects(imagekit.upload('fixture', bytes), /private file/);
  assert.equal(requests[3].init.method, 'DELETE');
});
