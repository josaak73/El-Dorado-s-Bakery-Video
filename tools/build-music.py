#!/usr/bin/env python3
"""Crea audios/musica-ducking.wav: la canción baja sola cuando habla la voz (sidechain) y sube en las pausas.
Lee los tiempos de las tomas desde las etiquetas <audio id="voz-..."> de index.html."""
import re, subprocess, os
R = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
html = open(R + '/index.html').read()
total = float(re.search(r'id="root"[^>]*data-duration="([0-9.]+)"', html).group(1))
tags = re.findall(r'<audio id="voz-[^"]+" src="([^"]+)" data-start="([0-9.]+)"', html)
song = R + '/audios/soundtrack por debajo.mpeg'
inp = []; fl = []
for i, (src, st) in enumerate(tags):
    inp += ['-i', R + '/' + src]; fl.append(f'[{i}:a]adelay={int(float(st)*1000)}:all=1,apad=whole_dur={total}[v{i}]')
n = len(tags)
mix = ''.join(f'[v{i}]' for i in range(n))
fl.append(f'{mix}amix=inputs={n}:normalize=0:duration=longest,atrim=0:{total},aformat=channel_layouts=stereo[sc1]')
inp += ['-i', song]
fl.append(f'[{n}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:{total},loudnorm=I=-19:TP=-2:LRA=11,'
          f'equalizer=f=2200:t=q:w=0.8:g=-4,equalizer=f=350:t=q:w=1:g=-2,afade=t=in:st=0:d=2,afade=t=out:st={total-5}:d=5[mus]')
fl.append('[mus][sc1]sidechaincompress=threshold=0.02:ratio=4.5:attack=40:release=700:makeup=1:level_sc=1[duck]')
fl.append(f'[duck]atrim=0:{total}[out]')
cmd = ['ffmpeg', '-v', 'error', '-y'] + inp + ['-filter_complex', ';'.join(fl), '-map', '[out]', '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s16le', R + '/audios/musica-ducking.wav']
subprocess.check_call(cmd)
print('musica-ducking.wav listo,', total, 's')
