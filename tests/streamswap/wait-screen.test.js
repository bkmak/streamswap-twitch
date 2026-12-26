const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { fn, source, playBreak, T0 } = require('./harness');

function setup() {
    const { document } = new JSDOM('<div class="video-player"><div><video></video><div id="controls"></div></div></div>').window;
    const video = document.querySelector('video');
    const media = { currentTime: 0, videoWidth: 0, paused: false };
    for (const key of Object.keys(media)) { Object.defineProperty(video, key, { get: () => media[key] }); }
    const clock = { now: T0, tick: null };
    class FakeDate extends Date { static now() { return clock.now; } }
    const player = { isLive: true, userPauseIntent: false };
    const update = new Function('document', 'playerBufferState', 'console', 'Date', 'setInterval', 'clearInterval', 'AdWaitScreen', 'cachedPlayerRootDiv', 'getPlayerVideoElement',
        /^    const adWaitState = .*$/m.exec(source)[0] + ['updateAdWaitScreen', 'removeAdWaitScreen', 'tickAdWaitScreen'].map(fn).join('\n') + '\nreturn updateAdWaitScreen;')(
        document, player, { log() {} }, FakeDate, (callback) => { clock.tick = callback; return 1; }, () => { clock.tick = null; }, true, document.querySelector('.video-player'), () => video);
    const screen = () => { const el = document.querySelector('.tas-ad-wait'); return el && el.style.display !== 'none' ? el : null; };
    const run = (ms, playing = false) => {
        for (let i = 0; i < ms / 250; i++) {
            clock.now += 250;
            if (playing) { media.currentTime += 0.25; media.videoWidth = 1920; }
            if (clock.tick) { clock.tick(); }
        }
    };
    return { video, media, clock, player, update, screen, run };
}

test('a pre-roll shows the preview image and a countdown, under the player controls', () => {
    const page = setup();
    page.update({ hasAds: true, allBackupsAdLaden: true, channelName: 'someone', adEndsInMs: 30000 });
    page.run(2000);
    assert.match(page.screen().textContent, /Ads: 0:28 left/);
    assert.match(page.screen().textContent, /Preview image, not live/);
    assert.match(page.screen().firstChild.style.backgroundImage, /live_user_someone-/);
    assert.equal(page.screen().previousElementSibling, page.video);
    assert.equal(page.screen().nextElementSibling.id, 'controls');
    page.run(30000);
    assert.match(page.screen().textContent, /Almost there/);
});

test('it goes as soon as the picture moves, and is removed after the break', () => {
    const page = setup();
    page.update({ hasAds: true, adEndsInMs: 30000 });
    page.run(1000);
    page.run(500, true);
    assert.equal(page.screen(), null);
    page.update({ hasAds: false });
    page.run(500, true);
    assert.equal(page.clock.tick, null, 'its timer stops');
});

test('it never covers a playing video or one the viewer paused', () => {
    const page = setup();
    page.update({ hasAds: true, adEndsInMs: 60000 });
    page.run(5000, true);
    assert.equal(page.screen(), null, 'playing');
    page.player.userPauseIntent = page.media.paused = true;
    page.run(5000);
    assert.equal(page.screen(), null, 'paused by the viewer');
    page.player.userPauseIntent = page.media.paused = false;
    page.run(2000);
    assert.ok(page.screen(), 'a frozen last frame is covered');
    assert.equal(page.screen().firstChild.style.display, 'none', 'without the preview image');
});

test('the countdown it is given ends close to when the picture returns', async () => {
    const estimates = [];
    let start = null;
    const { state } = await playBreak({ polls: 1 });
    start = state.messages.filter((m) => m.adEndsInMs > 0).map((m) => m.adEndsInMs / 1000);
    estimates.push(...start);
    assert.ok(estimates.length > 0);
    // In the simulation a 44s pre-roll releases at 42s.
    for (const seconds of estimates) { assert.ok(Math.abs(seconds - 42) <= 4, seconds + 's'); }
});

test('no countdown is invented while Twitch has not declared the whole pod', () => {
    const estimate = new Function(fn('estimateAdWaitMs') + '\nreturn estimateAdWaitMs;')();
    const oneOfThree = { AdPodEndAt: 0, AdDeclaredEndAt: T0 + 15000, PodLength: 3, AdDeclaredStarts: new Set([T0]) };
    assert.equal(estimate(oneOfThree, T0), null);
    assert.equal(estimate({ ...oneOfThree, AdPodEndAt: T0 + 45000 }, T0), 49000);
});
