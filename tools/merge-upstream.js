// Merges ryanbr/TwitchAdSolutions into the current branch as one merge commit, ready for a pull request.
// Run on a clean branch: node tools/merge-upstream.js
//
// Upstream changes its version lines and files this fork does not ship in every release, so a plain `git merge` would
// always conflict. This settles those; a conflict in the code itself is reported and left in the tree to resolve.
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setVersion } = require('./set-version.js');

const UPSTREAM = 'https://github.com/ryanbr/TwitchAdSolutions.git';
const SCRIPT = 'vaft/vaft.user.js';
const REMOVED = ['strip', 'video-swap-new', 'vaft', 'comparison.md', 'full-list.md', 'issues.md'];// all of vaft/ but SCRIPT
const OURS = ['README.md', 'CHANGELOG.md', '.github'];

const HEADER_END = '// ==/UserScript==\n';
const splitHeader = (source) => {
    const end = source.indexOf(HEADER_END);
    if (end === -1) { throw new Error('no userscript header'); }
    return [source.slice(0, end), source.slice(end)];
};
const OUR_VERSION_BLOCK = /^ {4}const streamSwapVersion = [\s\S]*?^ {4}console\.log\('\[AD DEBUG\] StreamSwap [^\n]*\n/m;
const THEIR_VERSION_BLOCK = /^ {4}const ourTwitchAdSolutionsVersion = \d+;[^\n]*\n {4}console\.log\('\[AD DEBUG\] TwitchAdSolutions vaft v[^\n]*\n/m;

// Gives an upstream copy our header and version lines, so that a three-way merge sees only real changes.
function withOurVersionLines(theirs, ours) {
    const block = OUR_VERSION_BLOCK.exec(ours);
    if (!block) { throw new Error('StreamSwap version lines not found'); }
    const body = splitHeader(theirs)[1];
    if (!THEIR_VERSION_BLOCK.test(body)) { throw new Error('upstream version lines not found: ' + SCRIPT + ' changed shape'); }
    return splitHeader(ours)[0] + body.replace(THEIR_VERSION_BLOCK, () => block[0]);
}

const upstreamVersion = (source) => /^\/\/ @version +(\S+)$/m.exec(source)[1];

// Three-way merge of the script. Returns { text, conflicts }.
function mergeScript(base, ours, theirs) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'streamswap-'));
    try {
        const files = [ours, withOurVersionLines(base, ours), withOurVersionLines(theirs, ours)].map((text, i) => {
            const file = path.join(dir, ['ours', 'base', 'upstream'][i]);
            fs.writeFileSync(file, text);
            return file;
        });
        const run = spawnSync('git', ['merge-file', '-p', '-L', 'StreamSwap', '-L', 'base', '-L', 'upstream', ...files], { encoding: 'utf8', maxBuffer: 1 << 26 });
        if (run.status === null || run.status < 0 || run.status > 127) { throw new Error('git merge-file failed: ' + run.stderr); }
        const text = run.stdout.replace(/^( {4}const vaftVersion = ')[^']*'/m, (all, start) => start + upstreamVersion(theirs) + "'");
        return { text, conflicts: run.status };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

const nextMinor = (version) => { const [major, minor] = version.split('.').map(Number); return major + '.' + (minor + 1) + '.0'; };

module.exports = { withOurVersionLines, mergeScript, upstreamVersion, nextMinor };

function main() {
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
    const output = (values) => {
        if (process.env.GITHUB_OUTPUT) { fs.appendFileSync(process.env.GITHUB_OUTPUT, Object.entries(values).map(([k, v]) => k + '=' + v + '\n').join('')); }
    };
    if (git('status', '--porcelain')) { throw new Error('commit or stash your changes first'); }
    git('fetch', '-q', '--no-tags', UPSTREAM, 'master');
    const theirs = git('rev-parse', 'FETCH_HEAD');
    const base = git('merge-base', 'HEAD', theirs);
    // Upstream also commits to its testing scripts and docs; only a change to the script we ship matters.
    if (!git('diff', '--name-only', base, theirs, '--', SCRIPT)) {
        console.log('No new vaft release upstream.');
        output({ merged: 'false' });
        return;
    }
    const show = (commit) => execFileSync('git', ['show', commit + ':' + SCRIPT], { encoding: 'utf8', maxBuffer: 1 << 26 });
    const merged = mergeScript(show(base), show('HEAD'), show(theirs));
    const vaft = upstreamVersion(show(theirs));
    const version = nextMinor(upstreamVersion(show('HEAD')));

    spawnSync('git', ['merge', '--no-commit', '--no-ff', theirs], { stdio: 'ignore' });// conflicts are settled below
    git('rm', '-rfq', '--ignore-unmatch', '--', ...REMOVED, ...OURS);
    git('checkout', 'HEAD', '--', SCRIPT, ...OURS);
    fs.writeFileSync(SCRIPT, merged.conflicts ? merged.text : setVersion(merged.text, version));
    const date = new Date().toISOString().slice(0, 10);
    fs.writeFileSync('CHANGELOG.md', fs.readFileSync('CHANGELOG.md', 'utf8').replace(/^## /m,
        () => '## [' + version + '] - ' + date + '\n\n### Changed\n\n- Merged vaft ' + vaft + ' from upstream.\n\n## '));
    git('add', 'CHANGELOG.md');
    if (!merged.conflicts) { git('add', SCRIPT); }

    const unresolved = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
    if (merged.conflicts) { unresolved.push(SCRIPT); }
    if (unresolved.length) {
        console.error('::error::vaft ' + vaft + ' conflicts with StreamSwap in ' + unresolved.join(', ')
            + '. Run "node tools/merge-upstream.js" locally, resolve the conflict markers, then commit.');
        process.exitCode = 1;
        return;
    }
    git('commit', '-q', '-m', 'feat: merge vaft ' + vaft + ' from upstream');
    console.log('Merged vaft ' + vaft + ' as StreamSwap ' + version + '.');
    output({ merged: 'true', vaft, version });
}

if (require.main === module) { main(); }
