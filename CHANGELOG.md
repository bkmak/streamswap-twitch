# Changelog

StreamSwap follows [Semantic Versioning](https://semver.org/). Changes in vaft itself are in [upstream's changelog](https://github.com/ryanbr/TwitchAdSolutions/blob/master/CHANGELOG.md).

## [1.1.2] - 2026-12-30

### Fixed

- After a channel's recording, the stream returns to live sooner. The player can check for updates only every 10 seconds on a recording, and StreamSwap waited for three checks, which kept you on it for up to 30 seconds after the ads.

### Added

- A log line for longer buffering outside ad breaks. It says whether Twitch or the connection stopped answering, the broadcast was late, or downloads were slow.

## [1.1.1] - 2026-12-30

### Fixed

- The picture no longer comes back at 360p and then freezes when a backup stream's ads end a few seconds before the main stream's. StreamSwap now waits those few seconds and goes straight to the main stream.

## [1.1.0] - 2026-12-30

### Changed

- A channel's recording starts sooner. Once it is ready and the first three backup streams have ads, the other five are no longer checked first. On channels without a usable recording, every backup is still checked.

## [1.0.3] - 2026-12-26

### Fixed

- The picture no longer freezes for a few seconds after a reload. The jump to live went to the very end of the downloaded video, which left nothing to play.

## [1.0.2] - 2026-12-26

### Changed

- While a channel's recording plays, the label now says that it returns to live when the ads end.

## [1.0.1] - 2026-12-26

### Fixed

- With another copy of the script loaded first, such as the one built into some Brave versions, that copy no longer changes StreamSwap's backup requests. It turned all eight backup types into the same one, which left fewer chances of finding an ad-free stream.

## [1.0.0] - 2026-12-26

First release, based on vaft 68.5.144.

### Added

- Play the channel's own recording when every backup stream has ads. Ported from xBandaku/TwitchAdSolutions 68.5.63, which adapted it from Helli24/TwitchAdSolutions. Turn it off with `twitchAdSolutions_liveRecordingBackup`.
- Show the channel's preview image and a countdown instead of a black screen when nothing ad-free can play. Turn it off with `twitchAdSolutions_adWaitScreen`.
- Take over from another copy of the script that loaded first, such as the one built into some Brave versions, and stop its player monitor.

### Fixed

- A backup stream that stalls partway through a response now times out instead of freezing playback.
- A refused backup request is no longer sent twice in a row, and an Usher error now pauses that backup type for 5 seconds instead of using a new token on every check.
- `twitchAdSolutions_pinBackupPlayerType` set to `false` now turns pinning off for every backup type.
- Twitch's "stick around to support the stream" notice and "Ad" badge no longer stay on the player after a break.

### Removed

- The uBlock Origin, testing, `video-swap-new`, `strip`, and Brave-fix scripts. They remain available upstream.
