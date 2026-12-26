const test = require('node:test');
const assert = require('node:assert/strict');
const { playBreak } = require('./harness');

test('pinBackupPlayerType decides whether a clean backup is pinned', async () => {
    for (const [PinBackupPlayerType, expected] of [[true, 'site'], [false, null]]) {
        const { info } = await playBreak({ cleanBackups: true, polls: 2, options: { PinBackupPlayerType } });
        assert.equal(info.PinnedBackupPlayerType, expected, 'PinBackupPlayerType=' + PinBackupPlayerType);
    }
});
