# desin live: design

7 December 2026. For the owner's request: "can you add a microphone feature for the source? or desktop audio? i am trying to see if i can have this as a background for a live set so i'll just play a boiler room set. if there's an option to loop and do live (such that it randomly picks from a directory), that would be good".

## Intent

desin as a backdrop for a live set: the graph reacts to sound as it happens (a microphone in the room, or the sound of a browser tab or the screen, such as a set playing on YouTube), runs without end, fills the screen, and changes its footage by itself from a set of clips.

## Goals

- Sound in, live: the music numbers (`beat`, `kick`, `snare`, `hat`, and everything built on them: `beatcount`, `every`, formulas) follow live sound within a tenth of a second.
- Two inputs: a microphone (any input device the browser offers, so a loopback device works too) and the sound of a tab or screen (where the browser can share it).
- Endless: the project loops as it does when played (its ramps, keys and timed switches run again each pass), while the live sound's time, hits and beat number run on without wrapping.
- Shuffle: the footage changes to a random other video from the library every few bars.
- Full screen, and the screen stays awake.

## Non-goals

- No change to the project file. Live is a way of playing a project, not a part of it; nothing live is saved.
- No export while live (export stays the offline, exact path).
- No camera as a picture source, no MIDI, no second output window.
- The app does not play the live sound back (a microphone played back feeds back; a shared tab is heard from the tab itself).

## Anti-goals

- A project made before plays and exports exactly as before when live is off. The offline analysis (`analyse`) must give the same numbers as before for the same song.
- No sound leaves the machine: analysis is local, in the page.

## Approaches

1. **Live timing behind the same numbers (chosen).** Every frame is still a function of (project, t, timing). Live mode swaps the timing: hits found as the sound arrives, a tempo and beat phase estimated over a rolling window, and a clock that only runs forward. No node, shader or project format changes; every existing graph reacts live as it stands.
2. New "microphone" number nodes (level, bass, treble) beside the song's. More to learn, and existing graphs would not react without rewiring. Rejected.
3. Record a few seconds, analyse, loop. Not live. Rejected.

## How it works

**Capture.** `getUserMedia({ audio })` for the microphone (echo cancellation, noise suppression and gain control off: they eat the beat). `getDisplayMedia({ video, audio, systemAudio: 'include' })` for a tab or screen, with the same three off and the shared tab still heard where it plays (`suppressLocalAudioPlayback: false`), so a whole-screen share carries system sound where the browser can. The picture track is kept, unused, until live stops (some browsers end a share once its last picture track stops); if the share has no sound track, say so. "Tab sound" is offered only in Chromium-based browsers, the ones that share a tab's sound. The stream feeds an audio graph that reaches the speakers only through a gain of 0, so nothing is heard. If anything fails once the input is granted, every track and the audio context are let go before saying why; a start the person calls off while the browser is still asking (a stop, New, Open, an export) lets go of what the browser then grants. Samples reach the analysis without loss down to 20 frames a second of drawing.

**Analysis (`src/audio/live.ts`, pure, tested).** A streaming form of what `analyse` does offline, sharing its constants and FFT:
- per hop, the rise in the kick, snare and hat bands; a hit when it is the largest within three hops either side, over 1.5 times the average of the 43 hops before, and over a tenth of a running peak that fades (half in about ten seconds), with a floor so silence and hiss give nothing; hits no closer than 0.08 s per band. A hit is known about 40 ms after it sounds.
- tempo: every two seconds, `analyse` on the last twelve seconds gives a tempo and beat phase. The tempo in use changes only when two estimates in a row agree with each other (within 1%) and differ from it by more than 2%; the phase follows each estimate. The beat number never jumps: a new grid is placed on the phase the estimate gives, at the whole beat nearest the old grid's beat number at that moment.
- times are seconds on the live clock.

**Clock.** While live, the sound heard so far is the clock. The playhead is that time wrapped by the project's length, so the project loops exactly as it does when played; what was wrapped off is carried as the timing's song offset, so the music numbers read the unwrapped live time and the beat number never wraps. (Revised 7 December after the first build: a playhead that ran on past the project's length left ramps, keys, `between` and `progress` stuck at their end values.) The song, if any, is silent. Leaving live puts the playhead back to 0, paused.

**Timing.** `timing()` returns the live timing while live: live tempo, live first beat, live hits, and as song offset the live time less the playhead. `count`, `total` and `normalize`, which look at the whole clip, cover the current pass of the loop and are worked out again when a hit arrives or the tempo moves.

**Shuffle.** With shuffle on, every N bars of the live beat (N one of 4, 8, 16, 32; 8 to start) the source changes to a random other video in the library, starting at a random point of it, without touching the project (no history entry, no new length, no re-analysis, the graph untouched). Pictures and songs in the library are not picked. With one video or none it does nothing. The library gains "add folder" (every video in a folder at once). Leaving live puts the project's own video back, so the preview shows what an export would. (Revised 7 December after the first build: keeping the shuffled clip left the preview and the export showing different videos.)

**Screen.** A full-screen button on the result (and `f`), which shows only the result; `Esc` leaves. While live, a screen wake lock is held where the browser has one.

**Interface** (black, few words, as the rest): one "Live" button in the top bar. Off: it offers "microphone" and, where it can be shared, "screen sound" (the whole screen with system sound, a window or a tab; named "tab sound" until the owner asked on 7 December for the whole screen to be plainly on offer). On: it shows a small level meter and the live tempo, and offers "shuffle" (with the bar count) and "stop". The scrub bar, play button, length box and song strip are inert while live; Export is disabled. Refusals are said in the message line in plain words ("the microphone was not allowed", "that share has no sound: share a tab and tick its sound").

**Desktop app.** The microphone needs a usage sentence in the macOS bundle (`NSMicrophoneUsageDescription`). Tab and screen sound are not offered there (the system webview cannot share them): for system sound on a Mac, a loopback input device chosen as the microphone is the way, and the readme says so.

## Left to the builder

The audio plumbing (worklet or analyser polling) within "no loss down to 20 frames a second"; the menu's exact form; icon drawing; how the folder is read on the desktop.

## Not checkable here

A real microphone and a real shared tab cannot be driven from the test browser; a fake microphone fed from a file can (Chrome's fake media stream flags), and that is the end-to-end check. The desktop app's microphone prompt is the owner's to try.
