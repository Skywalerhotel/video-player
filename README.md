# video-player

A professional, dependency-free HTML/CSS/JS video player. Paste a URL and play it with custom controls — no frameworks, no build step.

## Features

- **URL input** — accepts YouTube URLs (`youtube.com/watch`, `youtu.be`, `/shorts/`, `/embed/`, `/live/`) and direct video file URLs (mp4, webm, ogg, …)
- **Native YouTube player** — YouTube videos play through the official IFrame Player API with a fully custom control bar
- **Seeking** — click or drag on the seek bar; buffered range is shown behind the played position
- **On-video gestures** — single tap toggles play/pause; double-tap the left/right side of the video seeks ∓/±10s with on-screen feedback (arrow keys also seek ±10s)
- **On-video controls** — the seekbar sits on the top row of the overlay and the buttons (play/pause, time, sound track, volume/mute, fullscreen) on the row below; the overlay auto-hides during playback, move the pointer or tap to bring it back. The **CC button is external**, below the video next to the buffer/source status
- **60s buffer target** — live "Buffer ahead" indicator (target: 60 seconds) with buffered progress on the seek bar and a spinning loader while buffering
- **Sound track** — audio track selector, populated from the source's alternative audio tracks where the browser exposes them
- **Closed captions (CC)** — toggle button, **off by default**; enabled when the source has caption tracks
- Volume / mute, playback fullscreen, and keyboard shortcuts (`Space`/`K` play-pause, `M` mute, `F` fullscreen, `C` captions)

## Usage

Serve the folder over HTTP (recommended) or open `index.html` directly:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Paste a URL into the input and press **Load**.

## Notes and limitations

- **CC on YouTube**: the IFrame Player API does not expose caption tracks, so the CC button is disabled for YouTube sources. Focus the player and press `C` to toggle YouTube's own captions (default: off).
- **Sound track on YouTube**: alternative audio tracks are not exposed by the API; the selector shows the default track only.
- **Sound track / CC on direct files**: depends on browser support — `audioTracks` / `textTracks` are available in Safari and for sources that provide tracks (e.g. HLS with alternate renditions or a video with embedded subtitles).
- The 60s buffer target is a monitoring indicator: browsers decide how much to buffer based on `preload="auto"` and network conditions; the UI shows how far ahead the buffered data extends and flags when it drops below 60s.

## Project structure

```
index.html      Markup: URL form, video stage, custom controls
css/styles.css  Dark professional theme
js/app.js       Player logic (YouTube IFrame API + native HTML5 video)
```
