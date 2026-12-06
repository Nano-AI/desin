# Eight slow bars of walking alone through rainy Japan (temple grounds, a hot-spring town, cedar steps), from footage
# that may be republished (every clip CC BY, the song CC0; see LICENCE-CHECK.md): the picture, a real rain bed from
# one of the walks, and the song excerpt. Modelled on samples/reel6/make-source.py; none of that video's footage or
# sound is used.
# usage: python3 -I make-source.py <samples folder>      (reads pub-rain/raw; writes pub-rain/source.mp4, song-excerpt.wav)
import math, os, subprocess, sys, wave
import numpy as np
os.chdir(sys.argv[1])
BPM, FPS, W, H, SR = 75, 30, 1280, 720, 44100
bar = 240 / BPM      # 3.2 s, 96 frames exactly
SONG = 'pub-rain/raw/music/into-the-mist-lofi-calm-relaxed.mp3'
SONG_BAR = 0         # from the track's first beat: four bars without drums, then the beat comes in at bar 4
TARGET = 62
RAW = 'pub-rain/raw/'
NARITA = 'crop=iw*0.9:ih*0.9:iw*0.05:ih*0.1,'       # the edge of the walker's umbrella dips into the top of the frame
def sound(path, start, seconds):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{start:.4f}', '-t', f'{seconds:.4f}', '-i', path, '-vn', '-ac', '2', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32).reshape(-1, 2) / 32768
    out = np.zeros((round(seconds * SR), 2), np.float32); out[:min(len(x), len(out))] = x[:len(out)]; return out
def frames(path, start, n, pre=''):
    vf = f'{pre}scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},fps={FPS}'
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{start:.4f}', '-i', path, '-vf', vf, '-frames:v', str(n), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.uint8).reshape(-1, H, W, 3)
# every shot is a walking shot: the camera moves through the place. (file, seconds into the file, crop)
SHOTS = [# the four bars without drums, a bar each
         ('FG5auaCKrZs_1750', 12.4, ''),         # an empty lane in a hot-spring town, the road shining wet
         ('GeIiRE0LyG0', 152.0, NARITA),         # a park path in the rain, under trees
         ('F6NbK6YYnXw_700', 4.0, ''),           # up mossy stone steps in a cedar forest
         ('GeIiRE0LyG0', 747.0, NARITA),         # wide stone steps up to a red hall
         # the beat, half a bar each
         ('GeIiRE0LyG0', 1769.0, NARITA),        # wet steps between old stone walls
         ('F6NbK6YYnXw_990', 4.0, ''),           # steps between stone lanterns
         ('GeIiRE0LyG0', 1591.0, NARITA),        # toward a temple hall under a dark sky
         ('FG5auaCKrZs_800', 1.0, ''),           # mossy steps under a rusted arch
         ('GeIiRE0LyG0', 539.0, NARITA),         # stone steps toward a red pagoda
         ('FG5auaCKrZs_1200', 4.0, ''),          # a path through wet woods
         ('GeIiRE0LyG0', 2309.0, NARITA),        # past a stone lantern toward a red hall
         ('GeIiRE0LyG0', 2645.0, NARITA)]        # a pagoda, black against the sky
cuts = [0, 1, 2, 3, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8]
edges = [round(c * bar * FPS) for c in cuts]
assert len(SHOTS) == len(edges) - 1 and all(abs(c * bar * FPS - e) < 1e-6 for c, e in zip(cuts, edges)), 'a cut is off its bar line'
total = edges[-1] / FPS
enc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-an',
                        '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-g', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
                        'pub-rain/silent.mp4'], stdin=subprocess.PIPE)
for k, ((stem, at, crop), a, z, c) in enumerate(zip(SHOTS, edges, edges[1:], cuts)):
    shot = frames(f'{RAW}{stem}.mp4', at, z - a, crop).astype(np.float32) / 255
    assert len(shot) == z - a, (stem, len(shot), z - a)
    lum = shot[::6, ::8, ::8] @ np.array([0.299, 0.587, 0.114], np.float32)
    mean, gamma = float(lum.mean()) * 255, 1.0
    for _ in range(5):      # the mean of a lifted picture is not the lifted mean: walk to the target
        cur = float((lum ** (1 / gamma)).mean()) * 255
        gamma = min(1.7, max(0.65, gamma * math.log(max(cur, 1) / 255) / math.log(TARGET / 255)))
    shot = shot ** (1 / gamma)
    grey = (shot @ np.array([0.299, 0.587, 0.114], np.float32))[..., None]
    shot = np.clip(grey + (shot - grey) * 0.85, 0, 1)                    # a little colour out, as the tape would
    shot = np.where(shot > 0.8, 0.8 + (shot - 0.8) * 0.7, shot)           # a knee on the overcast sky
    out = (shot * 255 + 0.5).astype(np.uint8)
    after = float((out[::6, ::8, ::8] @ np.array([0.299, 0.587, 0.114])).mean())
    print(f'{k:2d} {stem:18s} bar {c:4.1f} frames {a:3d}-{z:3d}  brightness {mean:5.1f} -> {after:5.1f}  gamma {gamma:.2f}  near-white {(out.max(-1) > 240).mean()*100:.1f}%')
    enc.stdin.write(out.tobytes())
enc.stdin.close(); enc.wait()
# a rain bed: three stretches of the Naritasan walk (rain on the walker's umbrella and the trees; its uploader says
# there is no narration and no music on it), crossfaded
parts = [sound(f'{RAW}GeIiRE0LyG0.mp4', s, 12) for s in (150, 420, 535)]
x = int(1.5 * SR); bed = parts[0]
for p in parts[1:]:
    ramp = np.linspace(0, 1, x)[:, None]
    bed = np.vstack([bed[:-x], bed[-x:] * (1 - ramp) + p[:x] * ramp, p[x:]])
bed = bed[:round(total * SR)]; bed *= 0.1 / max(float(np.sqrt((bed ** 2).mean())), 1e-4)
t = np.arange(len(bed)) / SR / bar
env = np.minimum(1, t / 0.3) * np.minimum(1, (8 - t) / 0.45)   # only the fades: the graph's sound slider brings it down as the beat comes in
bed = np.tanh(bed * env[:, None] * 1.5) / 1.5
def save(path, x):
    w = wave.open(path, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes()); w.close()
save('pub-rain/rain.wav', bed)
# the rain is the video's own sound track: the graph's `sound` slider on the video node plays it under the song
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'pub-rain/silent.mp4', '-i', 'pub-rain/rain.wav', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k',
                '-movflags', '+faststart', 'pub-rain/source.mp4'], check=True)
os.remove('pub-rain/silent.mp4'); os.remove('pub-rain/rain.wav')
# the song: eight bars from its first beat (found by folding the onsets onto the beat)
raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', SONG, '-vn', '-ac', '2', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True).stdout
s = np.frombuffer(raw, dtype=np.int16).astype(np.float32).reshape(-1, 2) / 32768
mono = s.mean(1); hop = 256
spec = np.abs(np.array([np.fft.rfft(mono[i:i + 1024] * np.hanning(1024)) for i in range(0, 60 * SR, hop)]))
flux = np.maximum(spec[1:] - spec[:-1], 0).sum(1)
beat = 60 / BPM; tt = (np.arange(len(flux)) + 1) * hop / SR
phases = np.arange(0, beat, 0.002)
first = float(phases[int(np.argmax([flux[np.abs(((tt - p + beat / 2) % beat) - beat / 2) < 0.012].sum() for p in phases]))])
start = first + SONG_BAR * bar
seg = s[round(start * SR):round(start * SR) + len(bed)].copy()
f = round(0.3 * SR); seg[:f] *= np.linspace(0, 1, f)[:, None]; f = round(bar * 0.45 * SR); seg[-f:] *= np.linspace(1, 0, f)[:, None]
save('pub-rain/song-excerpt.wav', seg * 0.72)   # the track is mastered loud: at 0.95 the app's mix with the rain went over full scale
low = spec[:, :12].sum(1)
for b in range(8):
    m = (tt >= start + b * bar) & (tt < start + (b + 1) * bar)
    print(f'  excerpt bar {b} {start + b * bar:6.2f}s  bass {"#" * int(low[1:][m].mean() / low.max() * 60)}')
print(f'{len(SHOTS)} shots, {total:.3f} s; song: first beat {first:.3f} s, excerpt from {start:.3f} s; rain bed peak {np.abs(bed).max():.2f}')
