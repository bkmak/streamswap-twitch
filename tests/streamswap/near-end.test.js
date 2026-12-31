const test = require('node:test');
const assert = require('node:assert/strict');
const { playBreak } = require('./harness');

test('a backup whose ad ends just before the main stream\'s is not switched to', async () => {
    // 2026-12-30, lyndel_muse: 360p came back 5s early, froze twice when main took over, and needed a reload.
    const near = await playBreak({ backupsAhead: 4000 });
    assert.deepEqual(near.served, ['black', 'live']);
    assert.deepEqual(near.problems, []);
    const inStep = await playBreak();
    assert.ok(near.blackSeconds <= inStep.blackSeconds + 4, near.blackSeconds + 's black, ' + inStep.blackSeconds + 's without the early backup');
    assert.ok(near.state.logs.some((l) => l.includes('Staying with the main stream')));
});

test('one whose ad ends well before is still used', async () => {
    const early = await playBreak({ backupsAhead: 20000 });
    assert.ok(early.served.includes('backup'), early.served.join());
});

test('a clean backup that is already playing is kept until the main stream is back', async () => {
    for (const midroll of [false, true]) {
        for (const backupsAhead of [6000, 8000, 10000, 14000]) {
            const { served } = await playBreak({ backupsAhead, midroll });
            const last = served.lastIndexOf('backup');
            assert.ok(last >= 0 && served[last + 1] === 'live', served.join());
        }
    }
});
