const test = require('node:test');
const assert = require('node:assert/strict');
const https = require('node:https');
const { Readable } = require('node:stream');
const { createTweetApi } = require('./tweet_api');

const keys = { TWITTER_API_KEY: 'old', BLIPBIRD_API_KEY: 'new' };

function mockApi(t, statusCode = 200, body = { tweets: [{ id: '42' }] }) {
  const calls = [];
  t.mock.method(https, 'get', (url, { headers }, callback) => {
    calls.push({ url: new URL(url), key: headers['X-API-Key'] });
    const response = Readable.from([JSON.stringify(body)]);
    response.statusCode = statusCode;
    response.headers = { location: 'https://example.invalid/' };
    callback(response);
    return { on() {}, setTimeout() {} };
  });
  return calls;
}

test('both thread requests use the selected key and preserve the cursor', async t => {
  const calls = mockApi(t);
  const api = createTweetApi({ ...keys, TWEET_API_PROVIDER: 'blipbird' });
  assert.equal((await api.fetchTweet('42')).id, '42');
  const query = 'from:alice conversation_id:42';
  await api.advancedSearch(query, 'a+=/');
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.url.origin, 'https://api.blipbird.com');
    assert.equal(call.key, 'new');
  }
  assert.equal(calls[0].url.pathname + calls[0].url.search, '/twitter/tweets?tweet_ids=42');
  assert.equal(calls[1].url.pathname, '/twitter/tweet/advanced_search');
  assert.deepEqual(Object.fromEntries(calls[1].url.searchParams), { query, queryType: 'Latest', cursor: 'a+=/' });
});

test('no automatic switch and no borrowing the legacy key', async t => {
  const calls = mockApi(t);
  await createTweetApi(keys).fetchTweet('42');
  assert.equal(calls[0].url.origin, 'https://api.twitterapi.io');
  assert.equal(calls[0].key, 'old');
  assert.equal(createTweetApi({ TWITTER_API_KEY: 'old', TWEET_API_PROVIDER: 'blipbird' }).enabled, false);
  assert.equal(createTweetApi({ BLIPBIRD_API_KEY: 'new' }).enabled, false);
  assert.equal(calls.length, 1);
});

test('a redirect cannot forward credentials', async t => {
  const calls = mockApi(t, 302);
  await assert.rejects(createTweetApi(keys).fetchTweet('42'), /HTTP 302/);
  assert.equal(calls.length, 1);
});

test('API errors cannot look like a successful archive', async t => {
  mockApi(t, 200, { status: 'error', tweets: [] });
  await assert.rejects(createTweetApi(keys).fetchTweet('42'), /Invalid tweet API response/);
});
