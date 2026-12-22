import asyncio, subprocess, wave, os, math, json
import numpy as np
import edge_tts

SR = 22050
VOICE = 'zh-CN-XiaoxiaoNeural'
RATE = '+0%'
LEAD = 1.2
GAP = 1.4
HOLD = 2.0

SCENES = [
    ("title",
     "欢迎来到数学小课堂！今天我们学习：有余数的除法。",
     "平均分物品时，有时会正好分完，有时会剩下一些不够再分。剩下的部分，就叫做余数。"),
    ("split",
     "看，17 个草莓，每 4 个装一盘，能装几盘呢？一盘放 4 个，4 盘一共装了 16 个。",
     "还剩 1 个，不够再装一盘。写成算式：17 除以 4 等于 4 余 1，商是 4，余数是 1。"),
    ("meaning",
     "读作：17 除以 4 等于 4 余 1。商 4 表示装了 4 盘，余数 1 表示剩下不够再分的 1 个。",
     "如果正好分完，没有剩下，余数就是 0，可以不写余数。"),
    ("rule",
     "想一想：余数能不能等于除数呢？如果剩下 4 个，每 4 个还能再装一盘，所以余数不能等于除数。",
     "余数一定要比除数小。除数是 4，余数只能是 1、2、3，最大是 3。"),
    ("maxmin",
     "记住：余数最大等于除数减 1。除数是 6，余数最大是 5；除数是 8，余数最大是 7。",
     "反过来，如果余数是 5，除数最小就是 5 加 1，等于 6。"),
    ("summary",
     "算 21 除以 5，想 5 乘几最接近 21 又比 21 小：5 乘 4 等于 20，商 4，余数是 21 减 20 等于 1。",
     "最后记住两句话：余数表示剩下不够再分的数；余数一定比除数小，最大是除数减 1。"),
]

work = 'tmp/rem-build'
os.makedirs(work + '/tts', exist_ok=True)

async def synth(i, text):
    mp3 = f'{work}/tts/l{i+1}.mp3'
    wav = f'{work}/tts/l{i+1}.wav'
    await edge_tts.Communicate(text, VOICE, rate=RATE).save(mp3)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', mp3, '-ar', str(SR), '-ac', '1', '-acodec', 'pcm_s16le', wav], check=True)
    with wave.open(wav, 'rb') as w:
        frames = w.readframes(w.getnframes())
        data = np.frombuffer(frames, dtype='<i2').astype(np.float64) / 32768.0
    return data

async def main():
    clips = []
    lines = []
    for si, (key, a, b) in enumerate(SCENES):
        clips.append(await synth(si * 2, a))
        clips.append(await synth(si * 2 + 1, b))
        lines.append(a)
        lines.append(b)
    durs = [len(c) / SR for c in clips]
    cap_dur = []
    for c in clips:
        # trim leading/trailing near-silence so captions align with actual speech
        nz = np.where(np.abs(c) > 0.012)[0]
        cap_dur.append((nz[0] / SR, nz[-1] / SR) if len(nz) else (0, len(c) / SR))

    scenes = []
    captions = []
    placement = []  # (clipIndex, absStart)
    t = 0.0
    for si, (key, a, b) in enumerate(SCENES):
        s_start = t
        l1 = t + LEAD
        l2 = l1 + durs[si * 2] + GAP
        s_end = l2 + durs[si * 2 + 1] + HOLD
        placement.append((si * 2, l1))
        placement.append((si * 2 + 1, l2))
        capOff1 = cap_dur[si * 2]
        capOff2 = cap_dur[si * 2 + 1]
        captions.append([round(l1 + capOff1[0] - 0.05, 3), round(l1 + capOff1[1] + 0.12, 3)])
        captions.append([round(l2 + capOff2[0] - 0.05, 3), round(l2 + capOff2[1] + 0.12, 3)])
        scenes.append({
            'key': key,
            'start': round(s_start, 3),
            'duration': round(s_end - s_start, 3),
            'line1Start': round(l1, 3),
            'line2Start': round(l2, 3),
            'line1Dur': round(durs[si * 2], 3),
            'line2Dur': round(durs[si * 2 + 1], 3),
        })
        t = s_end
    total = t
    print('scene durations:', [s['duration'] for s in scenes], 'total', round(total, 2))

    total_samples = int(round(total * SR))
    mix = np.zeros(total_samples, dtype=np.float64)
    for ci, start in placement:
        clip = clips[ci].copy()
        peak = np.max(np.abs(clip)) or 1.0
        clip = clip / peak * 0.84
        fade = int(0.012 * SR)
        if len(clip) > fade * 2:
            clip[:fade] *= np.linspace(0, 1, fade)
            clip[-fade:] *= np.linspace(1, 0, fade)
        s0 = int(round(start * SR))
        s1 = min(total_samples, s0 + len(clip))
        mix[s0:s1] += clip[:s1 - s0]

    # gentle background music (C major pentatonic pluck + soft pad)
    bpm = 80.0
    beat = 60.0 / bpm
    bar = beat * 4
    progression = [[60, 64, 67, 72], [57, 60, 64, 69], [53, 57, 60, 65], [55, 59, 62, 67]]
    def midi_hz(note): return 440.0 * (2 ** ((note - 69) / 12.0))
    def add_tone(buf, start, freq, duration, amp, shape='pluck'):
        s0 = int(round(start * SR)); n = int(round(duration * SR))
        if s0 >= len(buf) or n <= 0: return
        n = min(n, len(buf) - s0)
        tt = np.arange(n) / SR
        if shape == 'pluck':
            env = np.exp(-tt * 4.2) * (1 - np.exp(-tt * 220))
            w = np.sin(2 * math.pi * freq * tt) + 0.32 * np.sin(4 * math.pi * freq * tt) + 0.12 * np.sin(6 * math.pi * freq * tt)
        else:
            env = np.clip(np.minimum(tt / 0.5, 1.0) * np.minimum((duration - tt) / 0.7, 1.0), 0, 1)
            w = np.sin(2 * math.pi * freq * tt) + 0.25 * np.sin(4 * math.pi * freq * tt)
        buf[s0:s0 + n] += w * env * amp
    tm = 0.0; bi = 0
    while tm < total + 0.01:
        chord = progression[bi % len(progression)]
        for note in chord[:3]:
            add_tone(mix, tm, midi_hz(note - 12), bar * 1.05, 0.03, 'pad')
        for k, p in enumerate([0, 1, 2, 3, 2, 1, 2, 1]):
            add_tone(mix, tm + k * (beat / 2), midi_hz(chord[p] + 12), 0.9, 0.06, 'pluck')
        tm += bar; bi += 1
    fi = int(1.6 * SR); fo = int(3.0 * SR)
    mix[:fi] *= np.linspace(0, 1, fi)
    mix[-fo:] *= np.linspace(1, 0, fo)
    peak = np.max(np.abs(mix))
    if peak > 0.98:
        mix = mix / peak * 0.98

    pcm = (np.clip(mix, -1, 1) * 32767).astype('<i2')
    os.makedirs(work + '/hf/assets/audio', exist_ok=True)
    wav_path = work + '/hf/assets/audio/mix.wav'
    with wave.open(wav_path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav_path, '-codec:a', 'libmp3lame', '-b:a', '64k', '-ac', '1', work + '/mix.mp3'], check=True)

    meta = {
        'compositionId': 'math-g2-rem',
        'voice': VOICE,
        'rate': RATE,
        'total': round(total, 3),
        'scenes': scenes,
        'captions': captions,
        'lines': lines,
    }
    with open(work + '/timing.json', 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)
    print('mp3 KB', round(os.path.getsize(work + '/mix.mp3') / 1024, 1))

asyncio.run(main())
