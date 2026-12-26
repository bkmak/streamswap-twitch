const test = require('node:test');
const assert = require('node:assert/strict');
const { playBreak, source, fn } = require('./harness');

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
        assert.equal(result.state.tokens.length, 8, 'no further backup search while it plays');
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
    assert.deepEqual(result.served, ['recording', 'black', 'backup', 'live']);
    assert.deepEqual(result.problems, []);
});

test('the setting reaches the worker, and a new master playlist resets the numbering', () => {
    assert.ok(source.includes('LiveRecordingBackup = ${LiveRecordingBackup};'));
    assert.ok(source.includes("localStorage.getItem('twitchAdSolutions_liveRecordingBackup') === 'false'"));
    assert.match(fn('hookWorkerFetch'), /streamInfo\.HighestServedSequence = 0;\n\s+streamInfo\.ReturnSequenceOffset = 0;/);
});
