# StreamSwap for Twitch

A Twitch ad blocker userscript. When an ad starts, it swaps in an ad-free copy of the stream. When there isn't one, it plays the channel's own recording, and if there's no recording either, it shows a preview image and a countdown instead of a black screen.

StreamSwap is a fork of `vaft` from [ryanbr/TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions). It isn't affiliated with Twitch.

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/). In Chrome, Brave, or Edge, also open the extension's **Details** page and turn on **Allow user scripts**.
2. Open [vaft.user.js](https://github.com/bkmak/streamswap-twitch/raw/master/vaft/vaft.user.js) and confirm the install.
3. Turn off any other Twitch ad blocker, then reload Twitch.

Your userscript manager updates it from this repository.

To check that it's running, press F12, open the **Console**, and look for a line starting `[AD DEBUG] StreamSwap`.

## What it adds to vaft

- **Channel recordings.** If every backup stream has ads, it plays the recording Twitch makes of the live stream, a little behind (usually under 30 seconds), then returns to live. This only works on channels that save their broadcasts for everyone.
- **Preview and countdown.** If nothing ad-free exists, you see the channel's latest preview image and the time left instead of a black screen.
- **Takes over from other copies.** Some Brave versions load their own older copy of vaft. StreamSwap takes over from it, so the two don't fight over the player.
- **Hides the leftover ad notice.** Twitch's "stick around to support the stream" banner no longer stays on the video after a break.
- **Backup search fixes.** Stalled downloads time out, and refused requests aren't repeated on every check.

## Settings

Paste a line into the browser console on Twitch, then reload. For example:

```js
localStorage.setItem('twitchAdSolutions_adWaitScreen', 'false');   // change a setting
localStorage.removeItem('twitchAdSolutions_adWaitScreen');         // back to the default
```

All names start with `twitchAdSolutions_`, the same as vaft, so existing vaft settings keep working.

| Setting | Default | What it does |
|---|---|---|
| `liveRecordingBackup` | `true` | Play the channel's recording when every backup has ads |
| `adWaitScreen` | `true` | Show the preview image and countdown instead of a black screen |
| `hideAdOverlay` | `false` | Hide the "Blocking ads" label |
| `backupTokensSignedOut` | `true` | Request backup streams as a signed-out viewer |
| `pinBackupPlayerType` | `true` | Try the backup that last worked first |
| `preferLowQualityBackup` | `true` | Allow a 360p backup when no full-quality one is free of ads |
| `reloadPlayerAfterAd` | `true` | Reload the player after an ad instead of pausing and resuming |
| `playerType` | `popout` | Player type used for the main stream: `popout`, `embed`, `site`, or `autoplay` |

[CLAUDE.md](CLAUDE.md) describes the rest.

## Known limits

- **You can still wait through some ads.** When you open a stream, Twitch may put ads on every copy of it. On a channel with no public recording, nothing ad-free exists until they end. Reloading can start them over.
- **7TV, BetterTTV, and FrankerFaceZ** also change the player. If playback freezes, try turning them off, starting with 7TV.
- **The leftover ad notice** is only recognized when Twitch is in English.

[DEBUG.md](DEBUG.md) explains the console messages.

## Development

Needs Node.js 22 or later.

```sh
npm ci
npm run lint
npm test
```

- The script is `vaft/vaft.user.js`. It keeps upstream's path so upstream changes merge cleanly.
- `tests/streamswap/` covers this fork's changes. `tests/test-shipped.js` is upstream's suite; checks for scripts this fork removed are counted as skipped.
- `node tools/set-version.js 1.2.3` sets the version. Add the same version to [CHANGELOG.md](CHANGELOG.md).
- `node tools/merge-upstream.js` merges the latest vaft. A weekly workflow does the same and opens a pull request.

## Credits

- [ryanbr](https://github.com/ryanbr/TwitchAdSolutions) and contributors, for the `vaft` this is built on
- [pixeltris](https://github.com/pixeltris/TwitchAdSolutions), who started TwitchAdSolutions
- [cleanlock](https://github.com/cleanlock/VideoAdBlockForTwitch), author of Video Ad-Block, for Twitch, which `vaft` credits as its origin
- [xBandaku](https://github.com/xBandaku/TwitchAdSolutions) and [Helli24](https://github.com/Helli24/TwitchAdSolutions), for the channel recording feature

## License

[MIT](LICENSE)
