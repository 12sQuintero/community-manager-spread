# Servicio de voz Qwen3-TTS con GPU NVIDIA (servicio «tts» de docker-compose.full.yml, perfil «qwen»).
# Las ruedas de PyTorch cu128 traen sus propias bibliotecas de CUDA: basta con el controlador de NVIDIA en el equipo.
FROM python:3.12-slim
# sox: lo pide la dependencia «qwen-tts-hf» (envoltorio de Python «sox», que llama al programa al importarse); sin él avisa
# «SoX could not be found!». Viene del repositorio oficial de Debian, no de una descarga suelta.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg sox && rm -rf /var/lib/apt/lists/*
COPY requirements-qwen.txt /tmp/requirements-qwen.txt
RUN pip install --no-cache-dir -r /tmp/requirements-qwen.txt && rm /tmp/requirements-qwen.txt
RUN useradd -m -u 10001 tts && mkdir -p /hf /cache && chown tts:tts /hf /cache
WORKDIR /app
COPY qwen_tts_server.py .
USER tts
# /hf: caché de Hugging Face (modelos); /cache: Whisper; /voices: voices.json y sus audios de referencia (solo lectura)
ENV HF_HOME=/hf XDG_CACHE_HOME=/cache QWEN_TTS_HOST=0.0.0.0 PYTHONUNBUFFERED=1 HF_HUB_DISABLE_TELEMETRY=1 \
    HF_HUB_DISABLE_SYMLINKS_WARNING=1
EXPOSE 8096
HEALTHCHECK --interval=15s --timeout=5s --start-period=240s --retries=5 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8096/health', timeout=4).status == 200 else 1)"
CMD ["python", "qwen_tts_server.py", "--voices", "/voices/voices.json"]
