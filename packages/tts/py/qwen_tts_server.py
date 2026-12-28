#!/usr/bin/env python3
"""Servicio local de voz con Qwen3-TTS (GPU) + tiempos por palabra (alineación forzada con Whisper).

Es el motor de voz principal (TTS_PROVIDER=qwen); si no responde, el proyecto vuelve a Edge TTS.
Dos formas de ejecutarlo:
  - Docker (recomendado): servicio «tts» de docker-compose.full.yml (perfil «qwen», GPU NVIDIA); arranca con el resto
    y los workers lo llaman por http://tts:8096. Imagen: packages/tts/py/Dockerfile.
  - En el equipo: pip install -r requirements-qwen.txt (Python 3.12) y ffmpeg; escucha en 127.0.0.1 y los contenedores
    lo llaman por http://host.docker.internal:8096.

Las voces se definen en un JSON FUERA del repositorio (pueden ser clones de voces reales: no se publican). En configuraciones mixtas se alterna
entre modelos para mantener solo uno en la GPU:
  - Voces del propio modelo (CustomVoice: Ryan, Serena, Aiden, Vivian…), sin grabación:
    {
      "model": "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice",
      "voices": {
        "rayan":  {"speaker": "Ryan"},
        "serena": {"speaker": "Serena", "instruct": "Tono cálido y cercano", "speed": 1.0}
      }
    }
    «instruct» (opcional) describe con palabras el estilo de la locución.
  - Clones a partir de una grabación (modelo Base):
    {
      "model": "Qwen/Qwen3-TTS-12Hz-1.7B-Base",
      "voices": {
        "rayan":  {"ref_audio": "referencia/voz.wav", "ref_text": "Lo que se dice en la grabación…"},
        "serena": {"ref_audio": "serena_ref.wav", "xvec_only": true, "speed": 1.0}
      }
    }
    Las rutas son relativas al JSON. «xvec_only» copia solo el timbre (el acento lo pone el modelo); sin él se
    imita también la forma de hablar de la grabación (necesita «ref_text», su transcripción exacta).
En modo mixto, «model» elige el de las voces de fábrica y «base_model» el de las referencias.

Uso: python qwen_tts_server.py --voices ruta/voices.json [--port 8096] [--ffmpeg ffmpeg] [--whisper small]
API:
    GET  /health  -> {"ok": true, "voices": [...], "languages": [...]}
    POST /v1/tts  {"text": "...", "voice": "rayan", "language": "es"}
         -> {"audio": "<MP3 en base64>", "words": [{"start", "end", "text"}], "duration": s}
"""
from __future__ import annotations

import argparse
import base64
import gc
import json
import logging
import os
import subprocess
import tempfile
import threading
import time
from pathlib import Path

import soundfile as sf
import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

LANGS = {
    "es": "Spanish", "en": "English", "fr": "French", "de": "German", "it": "Italian",
    "pt": "Portuguese", "ru": "Russian", "ja": "Japanese", "ko": "Korean", "zh": "Chinese",
}
MAX_CHARS = 6000
BASE_MODEL = "Qwen/Qwen3-TTS-12Hz-1.7B-Base"
CUSTOM_MODEL = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_CHARS)
    voice: str = Field(pattern=r"^[a-z0-9_-]{1,32}$")
    language: str = Field(default="es", pattern=r"^[a-z]{2}(-[A-Za-z]{2,4})?$")


def load_voices(path: Path) -> tuple[str, dict]:
    cfg = json.loads(path.read_text(encoding="utf-8"))
    voices = {}
    for name, v in cfg["voices"].items():
        speed = float(v.get("speed", 1.0))
        if not 0.7 <= speed <= 1.4:
            raise SystemExit(f"voz {name}: speed fuera de 0.7-1.4")
        if v.get("speaker"):  # el modelo valida el nombre al calentar (Ryan = ryan)
            if v.get("ref_audio"):
                raise SystemExit(f"voz {name}: usa speaker (voz del modelo) o ref_audio (clon), no los dos")
            voices[name] = {"speaker": str(v["speaker"]), "instruct": str(v.get("instruct", "")), "speed": speed}
            continue
        if not v.get("ref_audio"):
            raise SystemExit(f"voz {name}: falta speaker (voz del modelo) o ref_audio (clon)")
        ref = (path.parent / v["ref_audio"]).resolve()
        if not ref.is_file():
            raise SystemExit(f"voz {name}: no existe {ref}")
        if not v.get("xvec_only") and not v.get("ref_text"):
            raise SystemExit(f"voz {name}: falta ref_text (o usa xvec_only)")
        voices[name] = {"ref_audio": str(ref), "ref_text": v.get("ref_text", ""),
                        "xvec_only": bool(v.get("xvec_only")), "speed": speed}
    presets = sum("speaker" in v for v in voices.values())
    if not voices:
        raise SystemExit("No hay voces configuradas")
    default = cfg.get("model") or (CUSTOM_MODEL if presets else BASE_MODEL)
    if 0 < presets < len(voices):
        for voice in voices.values():
            voice["model"] = default if "speaker" in voice else cfg.get("base_model", BASE_MODEL)
    return default, voices



def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--voices", default=os.environ.get("QWEN_TTS_VOICES", ""), required=not os.environ.get("QWEN_TTS_VOICES"))
    ap.add_argument("--host", default=os.environ.get("QWEN_TTS_HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("QWEN_TTS_PORT", "8096")))
    ap.add_argument("--ffmpeg", default=os.environ.get("FFMPEG_PATH", "ffmpeg"))
    ap.add_argument("--whisper", default="small", help="modelo de Whisper para alinear (tiny/base/small)")
    a = ap.parse_args()

    model_id, voices = load_voices(Path(a.voices))
    from faster_qwen3_tts import FasterQwen3TTS  # importación tardía: los errores de configuración salen antes
    import stable_whisper

    # «Could not infer sample rate from base model; defaulting to 24000 Hz.»: faster-qwen3-tts busca el atributo `sample_rate` y el
    # tokenizador de qwen-tts lo llama `output_sample_rate`; cae a 24000, que es la frecuencia real del modelo (qwen-tts exige 24 kHz).
    # Se calla SOLO ese aviso y se comprueba la frecuencia debajo: si algún día no fuera 24 kHz, se avisa.
    logging.getLogger("faster_qwen3_tts.model").addFilter(
        lambda r: not r.getMessage().startswith("Could not infer sample rate from base model"))
    t0 = time.perf_counter()
    import torch
    active = None
    tts = None

    def select_model(target):
        # Solo durante el arranque o con el bloqueo de la GPU adquirido.
        nonlocal active, tts
        if active == target:
            return tts
        if tts is not None:
            torch.cuda.synchronize()
            active = tts = None
            gc.collect()
            torch.cuda.empty_cache()
        tts = FasterQwen3TTS.from_pretrained(target)
        if getattr(tts, "sample_rate", 24000) != 24000:
            print(f"Aviso: Qwen3-TTS genera a {tts.sample_rate} Hz", flush=True)
        active = target
        return tts

    select_model(model_id)
    aligner = stable_whisper.load_model(a.whisper, device="cuda")
    for v in voices.values():
        if v.get("model", model_id) == model_id:
            gen(tts, "Hola, esto es una prueba.", "Spanish", v)
    print(f"Qwen3-TTS listo en {time.perf_counter() - t0:.0f}s · voces: {', '.join(voices)}", flush=True)

    gpu = threading.Lock()  # una síntesis a la vez: las partes concurrentes del guion esperan turno
    app = FastAPI(title="Qwen3-TTS local")

    @app.get("/health")
    def health():
        return {"ok": True, "model": active, "voices": sorted(voices), "languages": sorted(LANGS)}

    @app.post("/v1/tts")
    def synth(req: TtsRequest):
        v = voices.get(req.voice)
        if not v:
            raise HTTPException(404, f"voz desconocida: {req.voice}")
        lang = LANGS.get(req.language[:2].lower())
        if not lang:
            raise HTTPException(400, f"idioma no soportado: {req.language}")
        text = " ".join(req.text.split())
        with tempfile.TemporaryDirectory(prefix="qwen-tts-") as d:
            wav, mp3 = Path(d, "voz.wav"), Path(d, "voz.mp3")
            with gpu:
                audio, sr = gen(select_model(v.get("model", model_id)), text, lang, v)
                sf.write(wav, audio, sr)
                # velocidad (atempo conserva el tono) y MP3 como el de Edge (24 kHz mono): las partes se unen con «-c copy»
                af = ["-af", f"atempo={v['speed']}"] if v["speed"] != 1.0 else []
                subprocess.run([a.ffmpeg, "-y", "-v", "error", "-i", str(wav), *af, "-ar", "24000", "-ac", "1",
                                "-c:a", "libmp3lame", "-b:a", "64k", str(mp3)], check=True, timeout=120)
                res = aligner.align(str(mp3), text, language=req.language[:2].lower(), verbose=None)
            words = [{"start": round(float(w.start), 3), "end": round(float(w.end), 3), "text": w.word.strip()}
                     for s in res.segments for w in s.words if w.word.strip()]
            duration = sf.info(str(wav)).duration / v["speed"]
            return {"audio": base64.b64encode(mp3.read_bytes()).decode("ascii"), "words": words,
                    "duration": round(duration, 3)}

    # Otros programas del equipo sondean los puertos locales con WebSocket (p. ej. Razer Synapse: GET /wyvrn/Synapse). El servicio no
    # usa WebSockets: esas peticiones reciben 404 y se callan sus dos avisos, que no indican ningún fallo (el filtro del registrador
    # sobrevive a la configuración de registro de uvicorn).
    logging.getLogger("uvicorn.error").addFilter(
        lambda r: not r.getMessage().startswith(("Unsupported upgrade request", "No supported WebSocket library")))
    uvicorn.run(app, host=a.host, port=a.port, log_level=os.environ.get("QWEN_TTS_LOG_LEVEL", "warning"))


def gen(tts, text: str, lang: str, v: dict):
    if "speaker" in v:
        wavs, sr = tts.generate_custom_voice(text=text, speaker=v["speaker"], language=lang, instruct=v["instruct"] or None)
        return wavs[0], sr
    kw = {"ref_audio": v["ref_audio"], "xvec_only": v["xvec_only"]}
    if not v["xvec_only"]:
        kw["ref_text"] = v["ref_text"]
    wavs, sr = tts.generate_voice_clone(text=text, language=lang, **kw)
    return wavs[0], sr


if __name__ == "__main__":
    main()
