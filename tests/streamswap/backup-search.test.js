const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { worker, playlist, okToken, source, T0, VARIANT } = require('./harness');

const adPoll = (now) => playlist({ name: 'main', now, born: T0, adLen: 30 });
async function search({ gql, usher, options, polls = 1 }) {
    const env = worker({ gql, options, fetch: async (input) => String(input).includes('usher')
        ? usher() : new Response(playlist({ name: 'backup', now: T0, born: T0, adLen: 30 })) });
    for (let i = 0; i < polls; i++) { await env.scope.processM3U8('main', adPoll(T0), env.fetch); }
    return env;
}

test('a response that stalls mid-body times out', async (t) => {
    const server = http.createServer((req, res) => { res.writeHead(200); res.write('#EXTM3U\n'); }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => { server.closeAllConnections(); server.close(); });
    const { scope } = worker({ gql: okToken, fetch });
    await assert.rejects(scope.fetchWithTimeout(fetch, 'http://127.0.0.1:' + server.address().port + '/', 200, 'test', true), { name: 'AbortError' });
});

test('every backup playlist fetch reads its body inside the timeout', () => {
    for (const label of ['Usher backup fetch', 'Backup variant fetch', 'Held session recheck']) {
        assert.match(source, new RegExp("fetchWithTimeout\\([^\\n]*'" + label + "[^\\n]*, true\\);"), label);
    }
});

test('a type refused a token is not asked again on the same poll', async () => {
    const { state } = await search({ gql: () => new Response('{"errors":[{"message":"server error"}]}') });
    const asked = state.tokens.reduce((all, type) => all.set(type, (all.get(type) || 0) + 1), new Map());
    assert.equal(asked.size, 8);
    // One retry is wanted: the third refusal switches the channel to signed-in tokens and tries that type again.
    assert.deepEqual([...asked.values()].sort(), [1, 1, 1, 1, 1, 1, 1, 2]);
});

test('an Usher error locks the type out instead of spending tokens every poll', async () => {
    const { state, info } = await search({ gql: okToken, usher: () => new Response('', { status: 403 }), options: { BackupTokensSignedOut: false }, polls: 3 });
    assert.equal(state.tokens.length, 8);
    assert.equal(info.FailedBackupPlayerTypes.size, 8);
});

test('a clean backup is still found with one token', async () => {
    const env = worker({ gql: okToken, fetch: async (input) => new Response(String(input).includes('usher')
        ? '#EXTM3U\n' + VARIANT + '\nhttps://cdn.invalid/clean.m3u8' : playlist({ name: 'clean', now: T0, born: T0 })) });
    assert.match(await env.scope.processM3U8('main', adPoll(T0), env.fetch), /\/clean-live-/);
    assert.equal(env.state.tokens.length, 1);
});
