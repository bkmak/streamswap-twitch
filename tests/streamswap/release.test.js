const test = require('node:test');
const assert = require('node:assert/strict');
const { source } = require('./harness');
const { read } = require('../extract.js');
const { setVersion, conflictNumber } = require('../../tools/set-version.js');
const { mergeScript, upstreamVersion, nextMinor } = require('../../tools/merge-upstream.js');

const version = upstreamVersion(source);

test('the version is the same everywhere it appears', () => {
    assert.match(source, new RegExp("const streamSwapVersion = '" + version.replaceAll('.', '\\.') + "';"));
    assert.ok(source.includes('const ourTwitchAdSolutionsVersion = ' + conflictNumber(version) + ';'));
    assert.match(read('CHANGELOG.md'), new RegExp('^## \\[' + version.replaceAll('.', '\\.') + '\\]', 'm'));
    assert.equal(setVersion(source, version), source);
});

test('newer versions get a higher conflict number, and a version it cannot encode is refused', () => {
    const numbers = ['1.0.0', '1.0.1', '1.1.0', '1.12.3', '2.0.0'].map(conflictNumber);
    assert.deepEqual(numbers, [...numbers].sort((a, b) => a - b));
    assert.throws(() => conflictNumber('1.100.0'));
    assert.equal(nextMinor('1.4.2'), '1.5.0');
});

test('it installs and updates from this repository', () => {
    for (const key of ['updateURL', 'downloadURL']) {
        assert.match(source, new RegExp('^// @' + key + ' +https://github\\.com/bkmak/streamswap-twitch/raw/master/vaft/vaft\\.user\\.js$', 'm'));
    }
});

// An upstream copy in miniature: its own header and version lines around the code.
const upstream = (release, code) => '// ==UserScript==\n// @name         TwitchAdSolutions (vaft)\n// @version      ' + release + '\n// ==/UserScript==\n(function() {\n'
    + "    const ourTwitchAdSolutionsVersion = 230;// Used\n    console.log('[AD DEBUG] TwitchAdSolutions vaft v' + ourTwitchAdSolutionsVersion + ' loading');\n" + code + '})();\n';
const fork = (code) => {
    const block = /^ {4}const streamSwapVersion = [\s\S]*?^ {4}console\.log\([^\n]*\n/m.exec(source)[0];
    return source.slice(0, source.indexOf('// ==/UserScript==')) + '// ==/UserScript==\n(function() {\n' + block + code + '})();\n';
};
const lines = (...changes) => { const all = Array.from({ length: 12 }, (_, i) => '    line' + i + '();\n'); for (const [i, text] of changes) { all[i] = '    ' + text + '\n'; } return all.join(''); };

test('an upstream release merges without touching our version lines', () => {
    const { text, conflicts } = mergeScript(upstream('68.5.144', lines()), fork(lines([1, 'ours();'])), upstream('68.5.145', lines([10, 'theirs();'])));
    assert.equal(conflicts, 0);
    assert.equal(text, fork(lines([1, 'ours();'], [10, 'theirs();'])).replace(/vaftVersion = '[^']*'/, "vaftVersion = '68.5.145'"));
});

test('a change to the same line is reported as a conflict', () => {
    const { text, conflicts } = mergeScript(upstream('68.5.144', lines()), fork(lines([5, 'ours();'])), upstream('68.5.145', lines([5, 'theirs();'])));
    assert.equal(conflicts, 1);
    assert.match(text, /<<<<<<< StreamSwap/);
});
