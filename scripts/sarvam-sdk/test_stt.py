import os
import sys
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

    audio_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name("sample_tts.wav")
    if not audio_path.is_file():
        raise SystemExit(f"Audio file not found: {audio_path}. Run test_tts.py first or pass an audio file path.")

    client = SarvamAI(api_subscription_key=api_key)
    with audio_path.open("rb") as audio_file:
        response = client.speech_to_text.transcribe(
            file=audio_file,
            model="saaras:v4",
            mode="transcribe",
        )

    print(f"Language: {response.language_code} (prob={response.language_probability})")
    print(f"Transcript: {response.transcript}")


if __name__ == "__main__":
    main()
