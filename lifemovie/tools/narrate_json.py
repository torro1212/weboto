# Like narrate.py, for a film JSON with stations[].say -> <outdir>/s_<i>.wav
import sys, json, os, soundfile as sf
from phonikud_onnx import Phonikud
from phonikud import phonemize
from piper_onnx import Piper
M, src, out = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out, exist_ok=True)
st = json.load(open(src, encoding='utf-8'))['stations']
nik = Phonikud(os.path.join(M, 'phonikud-1.0.int8.onnx'))
voice = Piper(os.path.join(M, 'michael.onnx'), os.path.join(M, 'model.config.json'))
for i, s in enumerate(st):
    ph = phonemize(nik.add_diacritics(s['say']))
    a, sr = voice.create(ph, is_phonemes=True, length_scale=1.08)
    sf.write(os.path.join(out, f's_{i}.wav'), a, sr)
    print(i, round(len(a) / sr, 2), ph)
