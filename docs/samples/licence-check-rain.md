# Licence check: rain walk sample (`site/media/samples/rain.mp4`)

Checked on 5 December 2026 (evening, Pacific time). The video is offered under **CC BY 4.0**: every clip is CC BY, the
rain sound comes from one of those clips, the song is CC0, nothing is ShareAlike.

## How each licence was read

- **YouTube**: `yt-dlp --skip-download --dump-json -- <id>` and the `license` field of the result. The fields kept for
  each video are in `raw/evidence/<id>.json`. The licence line below is that field, word for word.
- **Which CC BY version YouTube means**: YouTube's help page https://support.google.com/youtube/answer/2797468 links
  "the CC BY license" to https://creativecommons.org/licenses/by/4.0/; Wikimedia Commons marks YouTube imports as
  CC BY 3.0. I could not settle which applies to a given video from its own page; both are CC BY and both allow this.
- **Free Music Archive**: `curl` of the track page; the licence is the page's `<a rel="license" href=...>` link. The
  lines are in `raw/evidence/fma-tracks.txt`.
- **Is the uploader the maker?** The licence field proves only that the uploader chose CC BY. For each channel I read
  the description and looked at the footage for someone else's watermark, credits or music. A judgement, marked so.

## Assets used

| Asset | Licence line as fetched | Why I take the uploader to be the maker |
|---|---|---|
| `GeIiRE0LyG0` Japan In Between (@japaninbetween), "8月13日 千葉豪雨の数時間前｜雨の成田山を歩く • Naritasan Rain Walk • 4K", uploaded 2026-08-17, https://www.youtube.com/watch?v=GeIiRE0LyG0. Seven shots, and the rain sound. | `Creative Commons Attribution license (reuse allowed)` | Description, in the uploader's words: "On the morning of August 13, 2026, I walked through Naritasan in the rain." An hour of one unbroken walk under an umbrella; the only overlays are the video's own place names (none in the parts used). Judgement, and a comfortable one. |
| `FG5auaCKrZs` Xiaochen ON THE WAY (@xiaochenotw), "2024 Japan Trip, Walking in the Rain in Nagano Yudanaka｜Onsen Street｜Issa-no Sanpo Michi [4K HDR]", 2024-08-15, https://www.youtube.com/watch?v=FG5auaCKrZs. Three shots. | same words | Description: "Taking a walk in the hot spring town of Yudanaka on a rainy day, passing the Issa-no Sanpo Michi(Walkina Path)." A travel diary channel; one unbroken walk, no overlays seen. Judgement. |
| `F6NbK6YYnXw` AJChimaera (@AJChimaera), "Yamadera, Risshaku-ji mountain walk (4K)", 2026-04-24, https://www.youtube.com/watch?v=F6NbK6YYnXw. Two shots. | same words | Description: "Generally I avoid revisiting the same places multiple times, but here I made a very clear exception. My first visit to Japan I made sure to come here on an early autumn morning ..." A personal account of the walk filmed. Judgement. |
| Song: HoliznaCC0, "Into The Mist ( Lofi , Calm , Relaxed )", album "Public Domain Lofi", https://freemusicarchive.org/music/holiznacc0/public-domain-lofi/into-the-mist-lofi-calm-relaxed/ | `<a rel="license" href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0 Universal License</a>` | The artist's own page on Free Music Archive; the artist's bio there says the aim is "giving out truly unique and creative music for free as public domain". I cannot check a track for samples of other people's recordings; the dedication is the artist's statement. |

## The rain sound

Three 12 s stretches of `GeIiRE0LyG0` (from 2:30, 7:00 and 8:55), crossfaded. Its uploader says: "There is no
talking, narration or background music. Only rain, water, birds, footsteps and the natural sounds of Naritasan." I
cannot listen; measured, the sound is broadband noise at a fairly steady level (spectral flatness 0.73 to 0.80 on a
0 to 1 scale), which is consistent with rain on an umbrella and proves nothing more: a passer-by's voice in those
stretches would not show in that number. **Someone should listen to the video once.** No other clip's sound is used.

## People, plates, signs

- No people in any shot (the Yamadera and Yudanaka sections were chosen between passers-by; the Naritasan shots are
  of empty steps, paths and halls).
- The opening lane has a parked car, its plate too small to read, and an inn's sign as it stands in the street. The
  park path has a small notice board. Nothing is presented as endorsing anything.
- Temple and shrine buildings are filmed from public paths.

## Candidates turned down

| Candidate | Why |
|---|---|
| `fW6vHYZ8Yzc` Kmt Time, "Rain, Temple, Valley / 4k Walking in Narai juku, Japan"; `0nwm9PRoRzc` Kmt Time, "Dark Rain Ambience Walk ... Shizuoka" (CC BY field on both) | Five shots of the first cut came from these, and they were the best looking. But the Narai-juku film opens with an on-screen credit, "A Trip Film by KiLn" (`raw/rejected/on-screen-credit.jpg`), and nothing on the channel (@kttimes19, described only as "Cinematic Films in Japan") ties that name to "Kmt Time". It may well be the same person. I could not confirm it at the source, so both videos are out. If the owner can confirm it, the first cut can be put back: its five shots were `fW6vHYZ8Yzc_2050` from 1.0 s (the opening), `0nwm9PRoRzc_475` from 6.0 s and `0nwm9PRoRzc_385` from 8.0 s (both cropped `1280:544:0:48`), `fW6vHYZ8Yzc_1075` from 0.5 s and `fW6vHYZ8Yzc_3355` from 4.0 s, in place of the three Yudanaka shots and the Naritasan shots from 1591 s and 2309 s (the clips are in `raw/rejected/`). |
| `cpzkD11N8oQ` Japan In Between, rural Chiba in heavy rain (CC BY) | Nothing wrong with the licence; bright rice fields, not the mood. |
| `238mlWJ_zJY`, `Yy3FfMnfz20` Sit and Wander Tours (CC BY field) | Not raining, and titled "With Captions". Not fetched. |
| `3ld56YEoIKA` sn0w.mp4, Swiss forest in rain (CC BY field) | Not needed; not looked at closely. |
| `QfoVrJxS_-8` Jukeboxpunk (CC BY field) | A song is credited on it. |
| `7Ry47iaxx-w` Coriyo; `ciNyVTxXfZk` Globazine Magazine; Explore With Me 4K's Tokyo rain walks | People as the subject, or a magazine's edit. Not fetched. |
| HoliznaCC0: "Ghost Town", "Never Sleeping", "Canon Event", "Forgotten Keep Sakes", "Wetlands", "Going Home", "Still Life" (all CC0) | Fine; one song was enough. They are in `raw/music/`. |
| A separate rain recording (Freesound, Wikimedia Commons) | Not needed: the walk's own sound is rain. |
| Pexels, Pixabay, Mixkit, Videvo, Coverr | Not Creative Commons. Not looked at. |

The files of turned-down candidates that had been downloaded are in `raw/rejected/`. I did not delete them.

## Reproducing

`python3 -I make-source.py <samples folder>` builds `source.mp4` and `song-excerpt.wav` from `raw/`.
`build-graph.js` builds the graph in the dev app (after `samples/check/final10-helpers.js`); `rain-project.json` is the
project the app saved and `rain-app-export.mp4` its export.
