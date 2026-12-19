"""Starts Satark's voice service: voice/sidevoice_server.py run as if it sat in the framework's core/sidevoice folder,
so it finds the framework's voices, keys and helpers. The framework folder itself is never edited.

What it adds over the stock side voice (all set from scripts/start-all.ps1):
  FDX_SV_SPEED         pitch-kept speed-up of Meera's voice (qwen3-tts has no speed field)
  FDX_SV_MAX_PAUSE_MS  caps the silences inside a line, so she flows instead of stopping at every full stop
  FDX_SV_FLOW          reads punctuation the way people speak (on by default)

Usage: python voice_run.py <path to the framework's core/sidevoice/server.py> <port>
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "sidevoice_server.py")


def main() -> None:
    if len(sys.argv) < 3:
        print("usage: voice_run.py <framework core/sidevoice/server.py> <port>")
        sys.exit(2)
    target = os.path.abspath(sys.argv[1])
    port = sys.argv[2]
    core = os.path.dirname(os.path.dirname(target))
    for p in (core, os.path.dirname(target)):
        if p not in sys.path:
            sys.path.insert(0, p)
    sys.argv = [target, port]
    with open(SRC, encoding="utf-8") as f:
        code = compile(f.read(), target, "exec")
    print(f"satark voice: speed {os.environ.get('FDX_SV_SPEED', '1.0')}, max pause {os.environ.get('FDX_SV_MAX_PAUSE_MS', '0')} ms", flush=True)
    exec(code, {"__name__": "__main__", "__file__": target})


if __name__ == "__main__":
    main()
