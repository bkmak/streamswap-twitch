const test = require('node:test');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require('jsdom');
const { source } = require('./harness');

const VERSION_LINE = /const ourTwitchAdSolutionsVersion = \d+;/;
const ours = Number(/const ourTwitchAdSolutionsVersion = (\d+);/.exec(source)[1]);

// Loads copies of the script into one page, in order, and counts how often each copy's player monitor reschedules.
async function load(...copies) {
    const logs = [], ticks = new Map();
    const virtualConsole = new VirtualConsole().on('log', (...args) => logs.push(args.join(' ')));
    const { window } = new JSDOM('<div id="root"></div>', { url: 'https://www.twitch.tv/someone', runScripts: 'outside-only', virtualConsole });
    Object.assign(window, { Worker: class Worker {}, fetch: async () => ({}), Request: class {}, Headers, Response });
    Object.assign(window.URL, { createObjectURL: () => 'blob:x', revokeObjectURL() {} });
    const realSetTimeout = window.setTimeout;
    window.setTimeout = function(callback) {
        if (callback && callback.name === 'monitorPlayerBuffering') { ticks.set(callback, (ticks.get(callback) || 0) + 1); }
        return realSetTimeout.apply(this, arguments);
    };
    for (const copy of copies) { window.eval(copy); }
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const result = { logs: logs.join('\n'), monitors: [...ticks.values()], version: window.twitchAdSolutionsVersion };
    window.close();
    return result;
}
const copyWithVersion = (version) => source.replace(VERSION_LINE, 'const ourTwitchAdSolutionsVersion = ' + version + ';');

test('a copy that loaded first is taken over, whatever upstream version it is', async () => {
    for (const version of [216, 300]) {
        const { logs, monitors, version: active } = await load(copyWithVersion(version), source);
        assert.equal(active, ours);
        assert.match(logs, new RegExp('Another copy of this script \\(v' + version + '\\) loaded first'));
        assert.equal(monitors.length, 2);
        assert.equal(monitors[0], 1, 'its player monitor is not rescheduled');
        assert.ok(monitors[1] > 1, 'ours keeps running');
    }
});

test('a copy that loads later skips itself, and alone nothing is taken over', async () => {
    const later = await load(source, copyWithVersion(216));
    assert.match(later.logs, /CONFLICT: StreamSwap \S+ skipped/);
    assert.equal(later.monitors.length, 1);
    const alone = await load(source);
    assert.doesNotMatch(alone.logs, /Another copy|CONFLICT/);
    assert.ok(alone.monitors[0] > 1);
});
