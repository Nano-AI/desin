# Licence check: night drive sample (`site/media/samples/night.mp4`)

Checked on 5 December 2026 (evening, Pacific time). The video is offered under **CC BY 4.0**: every clip is CC BY, the
song is CC0, nothing is ShareAlike.

## How each licence was read

- **YouTube**: `yt-dlp --skip-download --dump-json -- <id>` and the `license` field of the result. The fields kept for
  each video (id, title, channel, channel URL, handle, upload date, licence, description) are in
  `raw/evidence/<id>.json`. The licence line below is that field, word for word.
- **Which CC BY version YouTube means**: YouTube's help page https://support.google.com/youtube/answer/2797468 links
  "the CC BY license" to https://creativecommons.org/licenses/by/4.0/ (five links on the page, fetched with `curl`).
  Wikimedia Commons marks YouTube imports as CC BY 3.0 (its `{{YouTube CC-BY}}` template). I could not settle which
  version applies to a given video from the video's own page; both are CC BY and both allow this use.
- **Free Music Archive**: `curl` of the track page; the licence is the page's `<a rel="license" href=...>` link. The
  lines are in `raw/evidence/fma-tracks.txt`.
- **Is the uploader the maker?** The licence field proves only that the uploader chose CC BY. For each channel I also
  read the description and looked at the footage for a third party's watermark, credits or music. That part is a
  judgement and is marked as one below.

## Assets used

| Asset | Licence line as fetched | Why I take the uploader to be the maker |
|---|---|---|
| `sUD8R3Er3r4` Tokyo Red Sun Drive, "Subaru Turbo Spooling Sound- Tokyo Night Drive", uploaded 2020-01-31, https://www.youtube.com/watch?v=sUD8R3Er3r4 | `Creative Commons Attribution license (reuse allowed)` | Description: "Driving on the highway in Tokyo with view to the Tokyo Tower and Tokyo skyline". One unbroken drive from a windscreen camera; the only overlay is the video's own title in its first seconds (not in the part used). Judgement. |
| `hftFAZL5gdQ` PJ Morrison, "LOUD REVVING and BURNOUTS at CAR MEET ...", 2020-09-07, https://www.youtube.com/watch?v=hftFAZL5gdQ | same words | A vlog: the channel's owner talks to his own camera at the start, then films the meet handheld; the description is about his own cars. Judgement. |
| `dGwoUe6rzDE` Japan Travel Rec, "4K Tokyo Night Riding Highway Tour in Asakusa ...", 2021-09-09, https://www.youtube.com/watch?v=dGwoUe6rzDE | same words | Description: "Watch and enjoy the night motorbike trip in Tokyo! On the way, we drop in at Kaminarimon". Also on Wikimedia Commons as `File:4K Tokyo Night Riding Highway Tour in Asakusa - Motorcycle & Walking Travel in Japan.webm`, where the API (`action=query&prop=imageinfo&iiprop=extmetadata`) gives `LicenseShortName: CC BY 3.0`, `Artist: Japan Travel Rec`, and the page carries `{{YouTube CC-BY|Japan Travel Rec}}` and a bare `{{LicenseReview}}`, which on Commons means the import is still waiting for a reviewer: a second person saw the same licence in 2022, no more than that. Judgement. |
| `3b4NicU9heI` Nero Ermes - piede alato, "Night Ride Yamaha R1... come ride with me in Rome", 2024-12-01, https://www.youtube.com/watch?v=3b4NicU9heI | same words | Description: "Let's have a quick night ride in Rome, I'll show you around", with the rider's own street-by-street chapter list. Judgement. |
| `9GTOayHXqx8` Bromé, "Motard Night - City Wheelies Sweden (Crash)", 2019-11-24, https://www.youtube.com/watch?v=9GTOayHXqx8 | same words | Description: "Sorry for the wind. But thats nature for you. So, its a pretty raw video ... Bike is Freeride E-xc Electric KTM 2016". Helmet camera, the rider's own captions. Judgement. |
| `Isp9-4wYiI0` Daring Whips, "Crazy Donuts and burnouts in California !!!!!! *bakersfield*", 2019-11-22, https://www.youtube.com/watch?v=Isp9-4wYiI0 | same words | A vlog: the owner films himself in his car, then the car park on his phone. Description: "California, Bakersfield carmeet takeover was crazy and very interesting". Judgement. |
| `J7-Lz5-L5nk` hoontron, "BMW M3 Chases LS 240SX RAW!!!!", 2020-04-12, https://www.youtube.com/watch?v=J7-Lz5-L5nk | same words | Description: "Riding shotgun with Greg in his LS Powered 240sx!!" (first person, from the passenger seat). Judgement. |
| `kQBPmRTIky0` hoontron, "Night Time Touge Drift", 2017-09-04, https://www.youtube.com/watch?v=kQBPmRTIky0 | same words | Description is only "Clubloose FNDP" (the event). Handheld from the trackside, no watermark, no credits; the channel's other uploads are the same kind of footage from the same scene, with tens of views. **The weakest evidence here: nothing in words says who held the camera.** Judgement. |
| `B7p4EFUtfdM` hoontron, "Night Time Drifting 350z, GTO, 240sx, Mustang", 2017-12-28, https://www.youtube.com/watch?v=B7p4EFUtfdM | same words | Empty description. As the row above, and equally weak. Judgement. |
| Song: HoliznaCC0, "Phonk ish", album "PHONK - AURA FARMING", https://freemusicarchive.org/music/holiznacc0/phonk-aura-farming/phonk-ish/ | `<a rel="license" href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0 Universal License</a>` | The artist's own page on Free Music Archive. Album description, in the artist's words: "These Phonk songs are my first attempt at the genre ... This music is completely Public Domain, so use it how you want!" I cannot check a track for samples of other people's recordings; the dedication is the artist's statement. |

## Sound inside the clips

I cannot listen. A clip's own sound is used only where the uploader describes the video as raw or as engine sound
and a check of the audio found no beat (the strength of the strongest repeat of the onset pattern between 50 and 200
BPM, 0 to 1; the song itself scores 0.51):

| Shot | Uploader's words | Beat strength | Sound |
|---|---|---|---|
| Rome, R1 (`3b4NicU9heI`) | "the symphony of the Yamaha R1's exhaust" | 0.17 | used |
| Wheelie (`9GTOayHXqx8`) | "Sorry for the wind ... its a pretty raw video" | 0.11 | used |
| In the drift car (`J7-Lz5-L5nk`) | "RAW!!!!" | 0.21 | used |
| Trackside drift (`kQBPmRTIky0`) | none | 0.72 to 0.78 | removed (it may be music, or an engine on its limiter) |
| Trackside drift (`B7p4EFUtfdM`) | none | 0.09 to 0.14 | removed (nothing said about it) |
| Car park (`Isp9-4wYiI0`), car meet (`hftFAZL5gdQ`), both Tokyo clips | vlogs, or nothing said | 0.10 to 0.32 | removed |

**This rests on the uploaders' words and a crude measure, not on hearing. Someone should listen to 3.2 to 6.4 s, 6.4
to 8.0 s and 11.2 to 12.8 s of the video once for music in the background.**

## People, plates, brands

- No person is the subject of a shot. Bystanders are in the background of the car meet and car park shots, small
  or seen from behind; a hooded figure stands beside the car in the donut shot, dark and small.
- Number plates: the coupe in the car park shot shows a front plate for under a second; enlarged, it cannot be read.
  The Corvette's plate is dark. Plates in the traffic shots are small and blurred.
- A shop's sign that was readable in the car park shot is cropped out. Car makers' badges and a banner on a
  windscreen appear as they were filmed; nothing is presented as endorsing anything.

## Candidates turned down

| Candidate | Why |
|---|---|
| `yXHM9KQ4M24` Papiano Biker, night ride into Johannesburg (CC BY field) | Was in the first cut. Its own description says "The owner of this channel is not the rider in all of the uploaded videos" and "All videos are AI generated". So the channel does not plainly make what it posts. Removed. |
| `J69FzmdYRN8`, `WT9GQ2YwzAU` RASCAL, supermoto wheelies in Seoul (CC BY field, "camera - gopro hero4") | The best wheelie footage found, but the channel's name is burned into the corner of every frame and the second is titled a compilation. The brief rules out anything with a watermark. Not used. |
| `155x3ffuoK4` Streethounds / V8CK, "DriftNight" (CC BY field) | Was in the first cut. An edited film with music on it, people's faces close to the camera, and a small letterboxed picture. Removed. |
| `OeD_YmtO9Dg` Built For Drift (CC BY field) | Another outfit's handles ("peasantfilms") are burned into the footage. Not plainly the uploader's. |
| `-7dLb67sRLU` FAwesome channel (CC BY field) | A logo through the whole video and a third party's song on it. |
| Sosi (`LB_QxlxJk4w`, `CynwA9xDRAk` and others; CC BY field) | Montages of Japanese street drifting with other artists' songs listed; nothing shows the channel filmed them. |
| `1qsfv9M7054` Krasimir Karamarinov, "Drift night (E46)" | A video game ("Another game play video"). |
| `kfn5oBvvDyo`, `CbVSU7BsuGU` kawibunga636 | Meme images and logos laid over the picture, channel marks in the corners, and too dark to read. |
| `T4XGFuC5s6A` Superbike Discovery | A logo across the bottom of every frame; too dark. |
| `3HEeevq1xfM`, `P6hlQTcJHOc` BlatBlatPewPew; `l69A87Asdkc` Kevin Patrick; `zas4qdPeQ0c` maxedmoto; `qQ968pwd55Y` aosmith | Daylight. |
| `VY53lO9igYE` kuantumfyzix; `_L16AGV8sQw` Nanotrox; `1J6JRacji4g` Corey DRIZZLE; `SCIyZjs29Js` ReverieImages | Too far, too dark or blurred to read. |
| `ee9npNzD94M` Motocolo125 | A second picture is inset over the frame. |
| `vpC9lsFgAvs` stealth_beast; `0c4rVcu1ilc` PrevernS1KRR | The camera looks at the rider's back the whole way (the owner's taste, not the licence). |
| `aQrmJ_2wGg0` Bryant Takahashi | A dark car interior with the driver in the frame. |
| `onUUcgfoUVM` K TUBE; `TA0xEHzYDBU` RebirthRides | Nothing wrong found; not needed. |
| "The Undrift", "EchoFrenzy" (CC BY field) | Descriptions read as machine-written; I could not tell that a person filmed them. Not fetched. |
| Wikimedia Commons: "Speed City KL - Saturday Night Drift Assault" (CC BY-SA 3.0, from Vimeo) | An aerial promotional edit, and ShareAlike would have put the whole video under BY-SA. Not needed. |
| Wikimedia Commons: "Cars driving at night.webm" (CC BY 3.0) | The author is given only as a YouTube user called "Editor". |
| HoliznaCC0, "Phonk Remix" (CC0 on its page) | The title says remix and the page does not say of what. Avoided. |
| Pexels, Pixabay, Mixkit, Videvo, Coverr | Not Creative Commons. Not looked at. |

The files of turned-down candidates that had been downloaded are in `raw/rejected/`. I did not delete them.

## Reproducing

`python3 -I make-source.py <samples folder>` builds `source.mp4` and `song-excerpt.wav` from `raw/`.
`build-graph.js` builds the graph in the dev app (after `samples/check/final10-helpers.js`); `night-project.json` is
the project the app saved and `night-app-export.mp4` its export.
