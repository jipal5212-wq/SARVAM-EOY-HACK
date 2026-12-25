import base64
import os
from pathlib import Path
from sarvamai import SarvamAI


def load_env(path: Path) -> None:
    if not path.is_file():
        return
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key, value = key.strip(), value.strip().strip('"').strip("'")
        if key and value and key not in os.environ:
            os.environ[key] = value


def main() -> None:
    load_env(Path(__file__).with_name(".env"))
    api_key = os.environ.get("SARVAM_API_KEY", "").strip()
    if not api_key:
        raise SystemExit("SARVAM_API_KEY is not set in .env")

    client = SarvamAI(api_subscription_key=api_key)
    response = client.text_to_speech.convert(
        text="Namaste! Welcome to Sarvam AI text to speech.",
        language_code="hi-IN",
        speaker="shubh",
        model="bulbul:v3",
        output_audio_codec="wav",
    )

    out_path = Path(__file__).with_name("sample_tts.wav")
    out_path.write_bytes(base64.b64decode(response.audios[0]))
    print(f"Saved TTS audio to {out_path} ({out_path.stat().st_size} bytes)")
    print(f"Request ID: {response.request_id}")


if __name__ == "__main__":
    main()
