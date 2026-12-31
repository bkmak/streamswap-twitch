const test = require('node:test');
const assert = require('node:assert/strict');
const { playBreak, worker, source, fn } = require('./harness');

for (const [name, options] of Object.entries({
    'a pre-roll': {}, 'a midroll': { midroll: true }, 'a 90s midroll': { midroll: true, adLen: 90 }
})) {
    test(name + ': the recording plays instead of a black screen, then one reload returns to live', async () => {
        const result = await playBreak({ recording: 'ok', ...options });
        assert.equal(result.blackSeconds, 0);
        assert.deepEqual(result.served, options.midroll ? ['live', 'recording', 'live'] : ['recording', 'live']);
        assert.equal(result.reloads, 1);
        assert.ok(result.state.messages.find((m) => m.key === 'ReloadPlayer').force, 'forced: that player looks healthy');
        assert.deepEqual(result.problems, [], 'segment numbers keep rising');
        assert.match(result.state.logs.find((l) => l.includes('Playing the live recording')), /ends (?:\d+\.\ds behind|level with) live/);
        assert.equal(result.state.tokens.length, 3, 'the search stops at the third backup with ads, and none runs while it plays');
        assert.ok(result.state.logs.some((l) => l.includes('served from the live recording')), 'the summary names what played');
        assert.deepEqual(result.signedInLookups, [], 'looked up signed out');
        const banner = result.state.messages.find((m) => m.key === 'UpdateAdBlockBanner' && /recording/.test(m.activeBackupPlayerType));
        assert.equal(banner.activeBackupPlayerType, 'recording, returns to live when the ads end');
    });
}

test('a clean backup is used first', async () => {
    const result = await playBreak({ recording: 'ok', cleanBackups: true });
    assert.ok(!result.served.includes('recording'));
    assert.equal(result.blackSeconds, 0);
});

test('a clean backup among the first three is still used first', async () => {
    const result = await playBreak({ recording: 'ok', cleanSession: 3 });
    assert.ok(!result.served.includes('recording'));
    assert.equal(result.blackSeconds, 0);
});

test('the search is only cut short for a recording that can play', async () => {
    for (const recording of ['none', 'subscribers', 'broken']) {
        const result = await playBreak({ recording, cleanSession: 8 });
        assert.ok(result.served.includes('backup') && !result.served.includes('recording'), recording + ': the eighth backup is found');
        assert.equal(result.blackSeconds, 0, recording);
        assert.equal(result.state.tokens.length, 8, recording);
        assert.ok(!result.state.logs.some((l) => l.includes('Backup search stopped')), recording);
    }
});

test('ad-stitched recordings are swapped for the clean files in their folder', async () => {
    assert.equal((await playBreak({ recording: 'stitched' })).blackSeconds, 0);
});

test('without a usable recording nothing changes', async () => {
    const off = await playBreak({ recording: 'ok', options: { LiveRecordingBackup: false } });
    assert.equal(off.counts.recording, 0, 'switched off, it is never requested');
    assert.ok(off.blackSeconds > 0);
    for (const recording of ['none', 'subscribers']) {
        const result = await playBreak({ recording });
        assert.deepEqual([result.served, result.blackSeconds, result.reloads], [off.served, off.blackSeconds, off.reloads], recording);
    }
});

test('a recording that disappears hands back to the backup search', async () => {
    const result = await playBreak({ recording: 'dies' });
    assert.deepEqual(result.served, ['recording', 'black', 'live']);
    assert.ok(result.state.tokens.length >= 11, 'searched in full again, not held on the shortened search');
    assert.deepEqual(result.problems, []);
});

test('the setting reaches the worker, and a new master playlist resets the numbering', () => {
    assert.ok(source.includes('LiveRecordingBackup = ${LiveRecordingBackup};'));
    assert.ok(source.includes("localStorage.getItem('twitchAdSolutions_liveRecordingBackup') === 'false'"));
    assert.match(fn('hookWorkerFetch'), /streamInfo\.HighestServedSequence = 0;\n\s+streamInfo\.ReturnSequenceOffset = 0;/);
});

test('after a clean poll in the break the search is not cut short, since the recording would not start', async () => {
    const { scope, info } = worker({ fetch: async () => new Response(''), gql: async () => new Response('') });
    scope.checkLiveRecording = async () => ({});
    info.LiveRecording = { master: 'm' };
    const types = ['site', 'site-IOS', 'channel_home_live'];
    info.LoggedBackupAdsByType = new Set(types);
    const canCut = () => scope.canCutSearchForRecording(info, types, info.Urls.main, '', null);
    assert.equal(await canCut(), true);
    info.PendingAdEndAt = 1;
    assert.equal(await canCut(), false);
    info.PendingAdEndAt = 0;
    info.LoggedBackupAdsByType.delete('site');
    assert.equal(await canCut(), false, 'only two of them had ads');
});

test('the return to live does not wait for three polls, which can be 10s apart on a recording', async () => {
    // 2026-12-30, fedoraglow: 45s of ads, 74s on the recording.
    for (const midroll of [false, true]) {
        const result = await playBreak({ recording: 'ok', midroll, recordingPollMs: 10000 });
        const adEnd = (midroll ? 20 : 0) + 44;
        assert.deepEqual(result.served, midroll ? ['live', 'recording', 'live'] : ['recording', 'live']);
        assert.ok(result.lastRecordingAt <= adEnd + 14, 'left ' + (result.lastRecordingAt - adEnd) + 's after the ads');
        assert.equal(result.reloads, 1);
        assert.deepEqual(result.problems, []);
    }
});
