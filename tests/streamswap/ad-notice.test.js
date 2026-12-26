const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM } = require('jsdom');
const { fn } = require('./harness');

const PAGE = `<div class="video-player"><div><video></video>
  <div id="notice"><p><span>Catch </span><b>Someone</b><span> right after this ad break; stick around to support the stream!</span></p></div>
  <div id="badge"><button><span>Ad</span></button></div>
  <div id="controls"><button id="play"></button><button></button><input type="range"><span id="other">Add to list</span></div>
  <div class="tas-adblock-overlay"><p id="banner">Blocking ads</p></div></div></div>
  <p id="chat">stick around after this ad break</p>`;

function setup() {
    const { document } = new JSDOM(PAGE).window;
    const state = { adBreakSeenAt: 0 };
    const hide = new Function('document', 'playerBufferState', 'console', fn('hideAdBreakNotice') + '\nreturn hideAdBreakNotice;')(document, state, { log() {} });
    const visible = (id) => {
        for (let el = document.getElementById(id); el; el = el.parentElement) { if (el.style.display === 'none') { return false; } }
        return true;
    };
    return { document, state, visible, run: () => hide(document.querySelector('.video-player')) };
}

test('nothing is hidden before an ad break', () => {
    const page = setup();
    page.run();
    assert.ok(page.visible('notice') && page.visible('badge'));
});

test('after a break the notice and the Ad badge go; video, controls, our banner and chat stay', () => {
    const page = setup();
    page.state.adBreakSeenAt = 1;
    page.run();
    assert.ok(!page.visible('notice') && !page.visible('badge'));
    for (const id of ['play', 'other', 'banner', 'chat']) { assert.ok(page.visible(id), id); }
    assert.notEqual(page.document.querySelector('video').style.display, 'none');
});

test('an element Twitch reuses for something else is shown again', () => {
    const page = setup();
    page.state.adBreakSeenAt = 1;
    page.run();
    page.document.getElementById('notice').innerHTML = '<p>Something else</p>';
    page.run();
    assert.ok(page.visible('notice'));
});
