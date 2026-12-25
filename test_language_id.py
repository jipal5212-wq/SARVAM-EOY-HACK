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
    for sample in [
        "Hello, how are you?",
        "नमस्ते, आप कैसे हैं?",
        "வணக்கம், நீங்கள் எப்படி இருக்கிறீர்கள்?",
    ]:
        response = client.text.identify_language(input=sample)
        print(f"{sample!r} -> lang={response.language_code}, script={response.script_code}")


if __name__ == "__main__":
    main()
