// Shared by the StreamSwap tests: runs the shipped worker code against a fake Twitch on a fake clock.
// Everything is read from vaft/vaft.user.js, so nothing here can drift from what users run.
const vm = require('node:vm');
const crypto = require('node:crypto');
const { read, extractFunction } = require('../extract.js');

const SCRIPT = 'vaft/vaft.user.js';
const source = read(SCRIPT);
const fn = (name) => extractFunction(SCRIPT, name);
// The functions the script really serializes into Twitch's player worker.
const WORKER_FUNCTIONS = [...source.matchAll(/^\s+\$\{(\w+)\.toString\(\)\}/gm)].map((m) => m[1]);

const T0 = Date.parse('2026-12-26T18:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
const VARIANT = '#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,CODECS="avc1.64002A,mp4a.40.2",VIDEO="chunked",FRAME-RATE=60.000';

// A worker scope. fetch and gql are the only ways out of it.
function worker({ fetch, gql, options = {} }) {
    const state = { now: T0, logs: [], messages: [], tokens: [] };
    class FakeDate extends Date {
        constructor(...args) { if (args.length) { super(...args); } else { super(state.now); } }
        static now() { return state.now; }
    }
    const scope = vm.createContext({
        console: { log: (...a) => state.logs.push(a.join(' ')), error() {} },
        URL, Response, Request, Blob, Uint8Array, atob, crypto: crypto.webcrypto, AbortController, setTimeout, clearTimeout,
        Date: FakeDate, pendingFetchRequests: new Map()
    });
    scope.self = scope;
    scope.fetch = fetch;
    scope.postMessage = (m) => state.messages.push(m);
    vm.runInContext(WORKER_FUNCTIONS.map(fn).join('\n') + '\ndeclareOptions(self);', scope);
    Object.assign(scope, options);
    scope.gqlRequest = async (body, signedOut) => {
        if (body.variables && body.variables.playerType && !body.variables.isVod) {
            state.tokens.push(body.variables.playerType + '/' + body.variables.platform);
        }
        return gql(body, signedOut);
    };
    const info = scope.createStreamInfo('fixture', 'master', '?a=1');
    info.Urls.main = { Resolution: '1920x1080', FrameRate: 60, Codecs: 'avc1.64002A', Audio: '', Video: 'chunked', Subtitles: '', Url: 'main' };
    scope.StreamInfosByUrl.main = info;
    scope.StreamInfos.fixture = info;
    return { scope, state, info, fetch };
}

// One session's playlist at `now`: 2s segments since `born`, an ad from adAt for adLen seconds, and Twitch's habit of
// holding the finished ad block, with its live marker, for another 30s.
function playlist({ name, now, born, adAt = 0, adLen = 0 }) {
    const count = Math.floor((now - born) / 2000) + 3;
    const from = adAt / 2, to = (adAt + adLen) / 2;
    const held = adLen > 0 && count > from && (now - born) / 1000 < adAt + adLen + 30;
    let first = Math.max(0, count - 6);
    if (held) { first = Math.min(first, Math.max(0, from)); }
    let text = '#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:' + first + '\n';
    if (held) {
        text += '#EXT-X-DATERANGE:ID="stitched-ad-' + name + '",CLASS="twitch-stitched-ad",START-DATE="' + iso(born + adAt * 1000) + '",DURATION=' + adLen
            + '.0,X-TV-TWITCH-AD-POD-LENGTH="1",X-TV-TWITCH-AD-POD-POSITION="0",X-TV-TWITCH-AD-POD-FILLED-DURATION="' + adLen
            + '",X-TV-TWITCH-AD-ROLL-TYPE="' + (adAt ? 'MIDROLL' : 'PREROLL') + '"\n';
        if (count > to) { text += '#EXT-X-DATERANGE:ID="source",CLASS="twitch-stream-source",START-DATE="' + iso(born + to * 2000) + '",X-TV-TWITCH-STREAM-SOURCE="live"\n'; }
    }
    for (let i = first; i < count; i++) {
        const isAd = i >= from && i < to;
        text += '#EXT-X-PROGRAM-DATE-TIME:' + iso(born + i * 2000) + '\n#EXTINF:2.000,' + (isAd ? 'DCM|1' : 'live')
            + '\nhttps://cdn.invalid/' + name + '-' + (isAd ? 'AD' : 'live') + '-' + i + '.ts\n';
    }
    return text;
}

const json = (value) => new Response(JSON.stringify(value));
const okToken = () => json({ data: { streamPlaybackAccessToken: { signature: 's', value: 'v' } } });

// Plays one break from start to finish, polling every 2s, and reports what the player was handed.
// recording: 'ok' | 'none' | 'subscribers' | 'stitched' (ad-laden playlists, clean files in its folder) | 'dies' | 'broken' (found, but its
// playlist never loads). cleanSession: the backup session, counted from 1, that has no ads.
// backupsAhead: how many ms sooner than main's the backups' ads end. recordingPollMs: the player's poll interval on the
// recording (up to 10s on live Twitch).
async function playBreak({ midroll = false, adLen = 44, recording = 'none', cleanBackups = false, cleanSession = 0, backupsAhead = 0, recordingPollMs = 2000, options = {}, polls = 60 } = {}) {
    const adAt = midroll ? 20 : 0;
    const born = {};
    let sessions = 0;
    const counts = { recording: 0 };
    let env = null;
    const fetch = async (input) => {
        const url = String(input), now = env.state.now;
        if (url.includes('/vod/123.m3u8')) {
            counts.recording++;
            if (recording === 'subscribers') { return new Response('', { status: 403 }); }
            return new Response('#EXTM3U\n' + (recording === 'stitched'
                ? VARIANT + ',STABLE-VARIANT-ID="1080p60",IVS-VARIANT-SOURCE="source"\nhttps://cdn.invalid/v1/vod/stitched.m3u8'
                : VARIANT + '\nhttps://recording.invalid/folder/chunked/index-dvr.m3u8'));
        }
        if (url.startsWith('https://recording.invalid/')) {
            counts.recording++;
            if (recording === 'broken') { return new Response('', { status: 404 }); }
            if (recording === 'dies' && now - T0 > 20000) { return new Response('', { status: 404 }); }
            const count = 360 + Math.floor((now - T0) / 10000);
            let text = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:11\n#ID3-EQUIV-TDTG:' + iso(now - 6000 - (now - T0) % 10000).slice(0, 19)
                + '\n#EXT-X-PLAYLIST-TYPE:EVENT\n#EXT-X-MEDIA-SEQUENCE:0\n';
            for (let i = 0; i < count; i++) { text += '#EXTINF:10.000,\n' + i + '.ts\n'; }
            return new Response(text);
        }
        if (url.includes('usher.ttvnw.net')) {
            const key = 'backup' + (++sessions);
            born[key] = now;
            return new Response('#EXTM3U\n' + VARIANT + '\nhttps://cdn.invalid/' + key + '.m3u8');
        }
        const key = /(backup\d+)\.m3u8/.exec(url)[1];
        return new Response(playlist({ name: key, now: now + backupsAhead, born: midroll || backupsAhead ? T0 : born[key], adAt, adLen: cleanBackups || key === 'backup' + cleanSession ? 0 : adLen }));
    };
    const signedInLookups = [];
    env = worker({ fetch, options, gql: async (body, signedOut) => {
        const isLookup = body.query || body.variables.isVod;
        if (isLookup && !signedOut) { signedInLookups.push(body); }
        if (body.query) {
            return body.query.includes('archiveVideo')
                ? json({ data: { user: { stream: { archiveVideo: recording === 'none' ? null : { id: '123', status: 'RECORDING' } } } } })
                : json({ data: { video: { seekPreviewsURL: 'https://recording.invalid/folder/storyboards/123-info.json' } } });
        }
        return body.variables.isVod ? json({ data: { videoPlaybackAccessToken: { signature: 's', value: 'v' } } }) : okToken();
    } });
    const { scope, state, info } = env;
    const numbers = new Map(), served = [], problems = [];
    let highest = -1, blackSeconds = 0, reloads = 0, seen = 0, lastRecordingAt = 0;
    for (let i = 0; i < polls; i++) {
        const text = await (scope.processWithLiveRecording || scope.processM3U8)('main', playlist({ name: 'main', now: state.now, born: T0, adAt, adLen }), fetch);
        const first = Number(/#EXT-X-MEDIA-SEQUENCE:(\d+)/.exec(text)[1]);
        const uris = text.split('\n').filter((l) => l && !l.startsWith('#'));
        uris.forEach((uri, n) => {
            if (numbers.has(uri) && numbers.get(uri) !== first + n) { problems.push(uri + ' renumbered at ' + i * 2 + 's'); }
            numbers.set(uri, first + n);
        });
        if (first + uris.length - 1 < highest - 10) { problems.push('numbering went back at ' + i * 2 + 's'); }
        highest = Math.max(highest, first + uris.length - 1);
        const last = uris[uris.length - 1];
        const kind = last.includes('recording.invalid') ? 'recording' : last.includes('-AD-') ? 'black' : last.includes('/main-') ? 'live' : 'backup';
        if (kind === 'black') { blackSeconds += 2; }
        if (kind === 'recording') { lastRecordingAt = (state.now - T0) / 1000; }
        if (served[served.length - 1] !== kind) { served.push(kind); }
        for (; seen < state.messages.length; seen++) {
            if (state.messages[seen].key !== 'ReloadPlayer') { continue; }
            // What a reload does: a new player with its own numbering loads a new master playlist.
            reloads++;
            numbers.clear();
            highest = -1;
            info.HighestServedSequence = info.ReturnSequenceOffset = 0;
            scope.HasTriggeredPlayerReload = true;
        }
        state.now += kind === 'recording' ? recordingPollMs : 2000;
    }
    return { ...env, lastRecordingAt, blackSeconds, served, problems, reloads, counts, signedInLookups };
}

module.exports = { SCRIPT, source, fn, worker, playlist, playBreak, json, okToken, T0, VARIANT };
