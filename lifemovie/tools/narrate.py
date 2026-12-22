# Generates the sample-film narration with a free, offline Hebrew voice.
# Voice: Phonikud TTS "michael" (Piper/VITS) + Phonikud diacritizer, from huggingface.co/Phonikud.
# License of the voice models: non-commercial (CC-NC) — fine for the demo; replace for production.
# Usage (Python 3.12): pip install phonikud phonikud-onnx piper-onnx soundfile
#   python narrate.py <models_dir>   -> writes narration/n_<i>.wav
import sys, json, os, soundfile as sf
from phonikud_onnx import Phonikud
from phonikud import phonemize
from piper_onnx import Piper
M = sys.argv[1]; here = os.path.dirname(os.path.abspath(__file__))
lines = json.load(open(os.path.join(here, 'narration/lines.json'), encoding='utf-8'))
nik = Phonikud(os.path.join(M, 'phonikud-1.0.int8.onnx'))
voice = Piper(os.path.join(M, 'michael.onnx'), os.path.join(M, 'model.config.json'))
for i, t in enumerate(lines):
    ph = phonemize(nik.add_diacritics(t))
    s, sr = voice.create(ph, is_phonemes=True, length_scale=1.15)
    sf.write(os.path.join(here, f'narration/n_{i}.wav'), s, sr)
    print(i, t, '->', ph)
