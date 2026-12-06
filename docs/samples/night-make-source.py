# Twelve bars of night driving from footage that may be republished (every clip CC BY, the song CC0; see
# LICENCE-CHECK.md): rollers first, then one hard moment a bar. Cut to the song's bars: the picture, the shots' own
# sound where the uploader says it is raw and nothing rhythmic is in it, and the song excerpt.
# Modelled on samples/reel5/make-source.py; none of that video's footage or sound is used.
# usage: python3 -I make-source.py <samples folder>      (reads pub-night/raw; writes pub-night/source.mp4, song-excerpt.wav)
import math, os, subprocess, sys, wave
import numpy as np

os.chdir(sys.argv[1])
# The song is 75 BPM in half time; the cut counts it double, 150, so a bar is 1.6 s and 48 frames exactly.
BPM, FPS, W, H, SR = 150, 30, 1280, 720, 44100
bar = 240 / BPM
SONG = 'pub-night/raw/music/phonk-ish.mp3'
SONG_BAR = 6         # the excerpt: two bars of intro, two of build, then the drop (bar 10 of the song counted at 150)
TARGET = 47          # mean brightness (0..255) each shot is brought toward; night stays night
RAW = 'pub-night/raw/'

def luma(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vf', 'fps=2,scale=160:90,format=gray', '-f', 'rawvideo', '-'],
                         capture_output=True).stdout
    px = np.frombuffer(raw, dtype=np.uint8)
    return float(px.mean()), float((px > 235).mean())

def sound(path, start, seconds):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{max(start, 0):.4f}', '-t', f'{seconds:.4f}', '-i', path, '-vn', '-ac', '2',
                          '-ar', str(SR), '-f', 's16le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32).reshape(-1, 2) / 32768
    out = np.zeros((round(seconds * SR), 2), np.float32)
    out[:min(len(x), len(out))] = x[:len(out)]
    return out

CLIPS = {   # name: file (what it shows)
    'tokyo':    'sUD8R3Er3r4_15',    # Tokyo, the Shuto expressway from a car, towers ahead
    'vette':    'hftFAZL5gdQ',       # a car meet: a white Corvette rolling past on underglow
    'shuto':    'dGwoUe6rzDE_290',   # Tokyo again, from a motorcycle
    'tunnel':   'sUD8R3Er3r4_285',   # the same drive, into a white tunnel
    'rome':     '3b4NicU9heI_35',    # Rome, a Yamaha R1 between the lanes of traffic
    'wheelie':  '9GTOayHXqx8',       # Sweden at dusk: the rider ahead on his back wheel
    'incar':    'J7-Lz5-L5nk',       # from the passenger seat of a drift car: the car ahead sideways in smoke
    'slide':    'kQBPmRTIky0',       # night drift practice: a car sideways past the camera, smoke behind
    'tandem':   'B7p4EFUtfdM',       # two cars drifting together into their own headlights
    'brz':      'Isp9-4wYiI0',       # a car park takeover on a phone: a coupe on purple underglow sliding by
    'donut':    'Isp9-4wYiI0',       # the same night: a white convertible turning donuts in its own smoke
    'pair':     'kQBPmRTIky0',       # two cars close together, headlights in their own smoke
    'smoke':    'B7p4EFUtfdM',       # the tail: headlights coming out of a wall of smoke
}
MARK = {'shuto': 'crop=iw:ih*0.80:0:ih*0.10,',                                  # black bars above and below
        'brz': 'crop=iw*0.8:ih*0.8:iw*0.1:ih*0.2,',                             # a shop's sign off the top
        'wheelie': 'crop=iw*0.72:ih*0.72:iw*0.14:ih*0.28,'}                     # most of the dusk sky off the top
# Shots whose own sound is used: only where the uploader calls the video raw or pure sound and a check of the audio
# found no beat in it (LICENCE-CHECK.md has the numbers). Everything else is silent. No sound is laid over a shot
# it does not belong to.
OWN = {'rome', 'wheelie', 'incar'}

def frames(path, start, n, pre=''):
    """n frames of a clip from `start` seconds, at the edit's size and rate, as an array"""
    vf = f'{pre}scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS}'
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{start:.4f}', '-i', path, '-vf', vf, '-frames:v', str(n), '-f', 'rawvideo',
                          '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.uint8).reshape(-1, H, W, 3)

# (clip, seconds into the file, how it plays)
PLAIN, RAMP, HIT = 0, 1, 2
# RAMP: starts at about three times speed and settles to real time, so the cut snaps.
# HIT: one sharp frame held for the first beat, then it moves off, settling.
SHOTS = [# bars 0-1, the intro, a cut every half bar. Rollers: cars and bikes just rolling
         ('tokyo', 8.0, PLAIN), ('vette', 95.6, PLAIN), ('shuto', 6.0, PLAIN), ('tunnel', 8.0, PLAIN),
         ('rome', 6.0, PLAIN),             # bars 2-3, the build: an R1 through traffic, the bike's own sound up
         # the drop, bars 4-11, one hard moment a bar: a bike, then the car park, then track drifting
         ('wheelie', 306.4, HIT),          # bar 4
         ('brz', 173.4, RAMP),             # bar 5
         ('donut', 514.5, PLAIN),          # bar 6
         ('incar', 33.1, PLAIN),           # bar 7
         ('slide', 96.6, HIT),             # bar 8
         ('tandem', 346.0, PLAIN),         # bar 9
         ('pair', 26.0, PLAIN),            # bar 10
         ('smoke', 406.5, PLAIN)]          # bar 11, the tail
cuts = [0, 0.5, 1, 1.5, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12]
edges = [math.ceil(c * bar * FPS - 1e-6) for c in cuts[:-1]] + [round(cuts[-1] * bar * FPS)]
assert len(SHOTS) == len(edges) - 1, (len(SHOTS), len(edges) - 1)
assert all(abs(c * bar * FPS - e) < 1e-6 for c, e in zip(cuts, edges)), 'a cut is off its bar line'
total = edges[-1] / FPS
BEAT = round(bar / 4 * FPS)
own = np.zeros((round(total * SR), 2), np.float32)       # the shots' own sound, cut as the picture is
GAIN = lambda b: 0.55 if b < 2 else 0.8 if b < 4 else 0.5   # the build is the bike's own sound, up
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-an',
                        '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-g', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
                        'pub-night/silent.mp4'], stdin=subprocess.PIPE)
for k, ((name, at, mode), a, z, c) in enumerate(zip(SHOTS, edges, edges[1:], cuts)):
    n = z - a
    pos, idx = 0.0, []
    for i in range(n):
        held = mode == HIT and i < BEAT
        idx.append(int(round(pos)))
        if held: continue
        moving = n - BEAT if mode == HIT else n
        j = i - BEAT if mode == HIT else i
        pos += 1 + (2.2 * (1 - j / max(moving - 1, 1)) ** 2 if mode in (RAMP, HIT) else 0)
    clip = frames(f'{RAW}{CLIPS[name]}.mp4', at, max(idx) + 1, MARK.get(name, ''))
    assert len(clip) > 0, name
    idx = [min(i, len(clip) - 1) for i in idx]
    shot = clip[idx].astype(np.float32) / 255
    # each shot to the same brightness, whatever its clip: night stays night, but never a black frame
    lum = shot[::3, ::8, ::8] @ np.array([0.299, 0.587, 0.114], np.float32)
    mean = float(lum.mean()) * 255
    gamma = 1.0
    for _ in range(5):      # the mean of a lifted picture is not the lifted mean: walk to the target
        cur = float((lum ** (1 / gamma)).mean()) * 255
        gamma = min(2.3, max(0.35, gamma * math.log(max(cur, 1) / 255) / math.log(TARGET / 255)))
    shot = shot ** (1 / gamma)
    shot = np.clip((shot - 0.5) * 1.07 + 0.5, 0, 1)
    shot = np.where(shot > 0.72, 0.72 + (shot - 0.72) * 0.62, shot)   # a knee on the lights: floodlit smoke and headlights stop short of white
    if gamma > 1.5:      # a shot lifted this far shows the camera's colour noise as purple blotches: take most colour out
        grey = (shot @ np.array([0.299, 0.587, 0.114], np.float32))[..., None]
        shot = np.clip(grey + (shot - grey) * (1 - 0.7 * min(1.0, gamma - 1.5)), 0, 1)
    out = (shot * 255 + 0.5).astype(np.uint8)
    after = float((out[::3, ::8, ::8] @ np.array([0.299, 0.587, 0.114])).mean())
    print(f'{k:2d} {name:9s} bar {c:5.2f} frames {a:3d}-{z:3d} from {len(set(idx)):3d}  brightness {mean:5.1f} -> {after:5.1f}  gamma {gamma:.2f}  near-white {(out.max(-1) > 240).mean()*100:.1f}%')
    enc.stdin.write(out.tobytes())
    if name in OWN:
        s = sound(f'{RAW}{CLIPS[name]}.mp4', at, n / FPS)
        rms = float(np.sqrt((s ** 2).mean()))
        if rms > 1e-4: s *= 0.2 / rms                    # every shot as loud as the next
        fade = min(len(s) // 2, 400)
        s[:fade] *= np.linspace(0, 1, fade)[:, None]; s[-fade:] *= np.linspace(1, 0, fade)[:, None]
        i = round(a / FPS * SR); own[i:i + len(s)] += s[:len(own) - i] * GAIN(c)
enc.stdin.close(); enc.wait()
own = np.tanh(own * 1.2) / 1.2
def save(path, x):
    w = wave.open(path, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()); w.close()
# the video's own sound track, which the graph's `sound` slider on the video node plays under the song
save('pub-night/sound.wav', np.tanh(own * 1.3))
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'pub-night/silent.mp4', '-i', 'pub-night/sound.wav', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k',
                '-movflags', '+faststart', 'pub-night/source.mp4'], check=True)
os.remove('pub-night/silent.mp4'); os.remove('pub-night/sound.wav')

# the song: twelve bars from SONG_BAR, starting on its first beat (found by folding the onsets onto the beat)
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', SONG, '-vn', '-ac', '2', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True).stdout
x = np.frombuffer(raw, dtype=np.int16).astype(np.float32).reshape(-1, 2) / 32768
mono = x.mean(1); hop = 256
spec = np.abs(np.array([np.fft.rfft(mono[i:i + 1024] * np.hanning(1024)) for i in range(0, 90 * SR, hop)]))
flux = np.maximum(spec[1:] - spec[:-1], 0).sum(1)
beat = 60 / (BPM / 2); t = (np.arange(len(flux)) + 1) * hop / SR
phases = np.arange(0, beat, 0.002)
score = [flux[np.abs(((t - p + beat / 2) % beat) - beat / 2) < 0.012].sum() for p in phases]
first = float(phases[int(np.argmax(score))])
start = first + SONG_BAR * bar
seg = x[round(start * SR):round(start * SR) + len(own)].copy()
seg = np.vstack([seg, np.zeros((len(own) - len(seg), 2), np.float32)])
f = round(0.4 * SR); seg[-f:] *= np.linspace(1, 0, f)[:, None]
save('pub-night/song-excerpt.wav', seg * 0.75)   # the song a little down, so the sound over it has room (the graph plays the sound at 0.64)
low = spec[:, :12].sum(1)                        # where the bass comes in: the drop should sit on bar 4 of the excerpt
for b in range(12):
    m = (t >= start + b * bar) & (t < start + (b + 1) * bar)
    print(f'  excerpt bar {b:2d} {start + b * bar:6.2f}s  bass {"#" * int(low[1:][m].mean() / low.max() * 60)}')
mean, blown = luma('pub-night/source.mp4')
print(f'{len(SHOTS)} shots from {len(set(CLIPS.values()))} files, {total:.3f} s; brightness {mean:.1f}, near-white {blown*100:.1f}%')
print(f'song: first beat {first:.3f} s, excerpt from {start:.3f} s; own-sound track peak {np.abs(own).max():.2f}')
