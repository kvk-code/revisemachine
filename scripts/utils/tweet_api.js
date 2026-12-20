const https = require('https');

function createTweetApi(env) {
  const blipbird = env.TWEET_API_PROVIDER === 'blipbird';
  const origin = blipbird ? 'https://api.blipbird.com' : 'https://api.twitterapi.io';
  const key = (blipbird ? env.BLIPBIRD_API_KEY : env.TWITTER_API_KEY)?.trim();

  function request(path) {
    if (!key) throw new Error('Missing tweet API key');
    return new Promise((resolve, reject) => {
      const req = https.get(origin + path, { headers: { 'X-API-Key': key } }, res => {
        // Never forward the API key to a redirect target.
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`Tweet API HTTP ${res.statusCode}`));
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('error', reject);
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            const data = JSON.parse(body);
            if (data.status === 'error' || !Array.isArray(data.tweets)) {
              return reject(new Error('Invalid tweet API response'));
            }
            resolve(data);
          } catch {
            reject(new Error('Invalid tweet API JSON'));
          }
        });
      });
      req.on('error', reject);
      req.setTimeout(30000, () => req.destroy(new Error('Tweet API timeout')));
    });
  }

  return {
    enabled: Boolean(key),
    async fetchTweet(tweetId) {
      const data = await request(`/twitter/tweets?tweet_ids=${encodeURIComponent(tweetId)}`);
      if (!data.tweets.length) throw new Error(`Tweet ${tweetId} not found`);
      return data.tweets[0];
    },
    advancedSearch(query, cursor = null) {
      const params = new URLSearchParams({ query });
      if (blipbird) params.set('queryType', 'Latest');
      if (cursor) params.set('cursor', cursor);
      return request(`/twitter/tweet/advanced_search?${params}`);
    }
  };
}

module.exports = { createTweetApi };
