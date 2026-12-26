# Sarvam Python SDK Experiments

Standalone scripts written while exploring individual Sarvam AI APIs before integrating them into the F*cp Next.js app.

| Script | API / Capability |
| --- | --- |
| `main.py` | Basic `sarvam-105b-conversations` chat completion |
| `test_stt.py` | Speech-to-Text (`saaras`) |
| `test_tts.py` | Text-to-Speech (`bulbul`) |
| `test_doc_ai.py` | Document AI / Sarvam Vision (`doc-ai/v1`) |
| `test_translate.py` | Text translation |
| `test_transliterate.py` | Transliteration |
| `test_language_id.py` | Language identification |
| `test_dictate.py` | Dictation pipeline |
| `test_decisions.py` | Decisions / structured checks |
| `test_models_v2.py` | Model listing / v2 checks |
| `test_responses.py` | Responses API checks |
| `test_voice_cloning.py` | Voice cloning API check |
| `test_pronunciation_dict.py` | Pronunciation dictionary API check |

## Run any script

From the repository root, with `SARVAM_API_KEY` set in `.env`:

```bash
pip install sarvamai python-dotenv
python scripts/sarvam-sdk/main.py
```
