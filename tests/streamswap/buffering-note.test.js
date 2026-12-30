const test = require('node:test');
const assert = require('node:assert/strict');
const { source, fn } = require('./harness');

// Plays `seconds` of buffering with a poll at each given time; each poll lists `perPoll` seconds of new video.
function buffering({ seconds, polls, perPoll = 2, inAdBreak = false, isLive = true }) {
    const logs = [], clock = { now: 1e6 };
    const note = new Function('playerBufferState', 'console', 'Date', /^    const bufferingNote = .*$/m.exec(source)[0] + '\n' + fn('noteBuffering') + '\nreturn noteBuffering;')(
        { inAdBreak, isLive }, { log: (m) => logs.push(m) }, { now: () => clock.now });
    let edge = 5e6;
    note('poll', edge);
    clock.now += 500;
    const start = clock.now;
    note('pause');
    for (const at of polls) { clock.now = start + at * 1000; edge += perPoll * 1000; note('poll', edge); }
    clock.now = start + seconds * 1000;
    note('play');
    note('play');
    return logs;
}

test('a long wait outside a break says what ran dry', () => {
    const every2s = [1, 3, 5, 7, 9, 11];
    const cases = [
        [{ seconds: 13, polls: [12] }, /13\.0s.*no playlist for 12\.5s/],
        [{ seconds: 13, polls: every2s, perPoll: 0 }, /13\.0s.*only 0s of new video/],
        [{ seconds: 13, polls: every2s }, /13\.0s.*12s of new video.*download/]
    ];
    for (const [options, expected] of cases) {
        const logs = buffering(options);
        assert.equal(logs.length, 1);
        assert.match(logs[0], expected);
    }
});

test('short waits, ad breaks and replays are not reported', () => {
    assert.deepEqual(buffering({ seconds: 1.5, polls: [1] }), []);
    assert.deepEqual(buffering({ seconds: 13, polls: [5], inAdBreak: true }), []);
    assert.deepEqual(buffering({ seconds: 13, polls: [], isLive: false }), []);
});

test('it hears about every poll, buffering pause and resume', () => {
    assert.ok(source.includes("noteBuffering('poll', e.data.newestSegmentMs);"));
    assert.ok(source.includes("noteBuffering('pause');"));
    assert.ok(source.includes("noteBuffering('play');"));
    assert.ok(fn('processM3U8').includes('newestSegmentMs: getPlaylistEdgeMs(textStr)'));
});
