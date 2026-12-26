const test = require('node:test');
const assert = require('node:assert/strict');
const { source } = require('./harness');

// The seek to live after a reload, run as shipped on a video with one buffered range.
function seekAfterReload({ from = 0, to, at, hardReload = true }) {
    const start = source.indexOf('                        if (postReloadVideo && postReloadVideo.buffered.length > 0 && postReloadVideo.readyState >= 3) {');
    const end = source.indexOf('\n                        }\n', start);
    assert.ok(start > 0 && end > start, 'block not found');
    const video = { currentTime: at, readyState: 4, buffered: { length: 1, start: () => from, end: () => to } };
    let gradual = false;
    new Function('postReloadVideo', 'hardReload', 'startDriftCorrection', 'console', source.slice(start, end) + '\n}')(video, hardReload, () => { gradual = true; }, { log() {} });
    return { ahead: to - video.currentTime, moved: video.currentTime - at, gradual };
}

test('the jump to live after a hard reload keeps 3s of video to play', () => {
    // 2026-12-26, almighty_tevin: 5.6s behind with 8.0s buffered; seeking to 8.0 froze the picture for 3.6s.
    for (const [to, at] of [[8, 2.4], [40, 1]]) {
        const { ahead, moved } = seekAfterReload({ to, at });
        assert.ok(Math.abs(ahead - 3) < 0.001, ahead + 's left to play');
        assert.ok(moved > 0, 'it still moves forward');
    }
});

test('a small distance is caught up gradually, as before', () => {
    assert.deepEqual(seekAfterReload({ to: 8, at: 4 }), { ahead: 4, moved: 0, gradual: true });
    assert.deepEqual(seekAfterReload({ to: 40, at: 1, hardReload: false }), { ahead: 39, moved: 0, gradual: true });
});
