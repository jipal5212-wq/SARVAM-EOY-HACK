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
    response = client.decisions.create(
        model="sarvam-prism",
        state="I want to save 10,000 rupees every month starting January.",
        questions={
            "track": {
                "type": "choice",
                "instructions": "Which hackathon track does this message belong to?",
                "criteria": {
                    "read_books": "Reading more books",
                    "hit_gym": "Fitness and workouts",
                    "save_money": "Personal finance and saving money",
                },
            }
        },
    )
    print(f"Model: {response.model}")
    print(f"Answers: {response.answers}")


if __name__ == "__main__":
    main()
