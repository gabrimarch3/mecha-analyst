FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    TZ=Europe/Rome

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY mecha_analyst ./mecha_analyst

# Il database vive qui: montalo come volume per non perdere lo storico ai riavvii
VOLUME ["/data"]

CMD ["python", "-m", "mecha_analyst.bot"]
