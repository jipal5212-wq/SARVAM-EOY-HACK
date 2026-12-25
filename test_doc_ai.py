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

    client = SarvamAI(api_subscription_key=api_key)

    if len(sys.argv) > 1:
        doc_path = Path(sys.argv[1])
        if not doc_path.is_file():
            raise SystemExit(f"File not found: {doc_path}")
        with doc_path.open("rb") as f:
            job = client.doc_ai.parse(file=[f], output_format="md")
        print("Parse job started:", job)
    else:
        caps = client.doc_ai.get_capabilities()
        print("Doc AI capabilities:", caps)
        print("\nTip: pass a PDF/image path to parse it: python test_doc_ai.py path/to/doc.pdf")


if __name__ == "__main__":
    main()
