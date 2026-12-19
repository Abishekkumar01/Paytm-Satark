"""Starts the voice engine with Satark's turn-taking.

The engine reads its turn-taking timings as module constants, so we load it as a module, set ours, and run it.
The framework file itself is never edited.

Why: a merchant thinks while she talks ("my payment... to Balaji... two thousand"). The stock timings end a
turn after 0.7 s of silence (0.3 s when the recogniser guesses a pause), so Meera answered half-sentences.
These timings wait for her to finish, and still answer about a second after she stops.

Usage: python engine_run.py <path to core/engine/engine.py> <port>
"""
import asyncio
import importlib.util
import os
import sys

# Silences are in milliseconds, times in seconds.
TUNE = {
    "END_SILENCE_MS": 1050,      # a normal sentence ends after this much quiet (stock 700)
    "SHORT_TURN_S": 1.2,         # a turn shorter than this ("my payment...") is usually the first half
    "SHORT_SILENCE_MS": 1400,    # ... so it waits longer (stock 1000)
    "SEMANTIC_MIN_MS": 650,      # the recogniser's "she paused" guess may end a turn only after this (stock 300)
    "HANGING_SILENCE_MS": 1800,  # a sentence left hanging ("... and", "... to") waits this long (stock 1200)
    "CONTINUE_S": 2.4,           # speech resumed this soon after a turn ended = the same question (stock 1.5)
    "EARLY_ASR_MS": 450,         # start transcribing at this much quiet, so the answer is still quick
    "BARGE_MS": 240,             # her talking over Meera this long stops Meera (a cough does not)
}


def main() -> None:
    path, port = os.path.abspath(sys.argv[1]), sys.argv[2]
    folder = os.path.dirname(path)
    sys.path.insert(0, folder)
    sys.argv = [path, port]
    spec = importlib.util.spec_from_file_location("engine", path)
    mod = importlib.util.module_from_spec(spec)
    sys.modules["engine"] = mod
    spec.loader.exec_module(mod)
    for k, v in TUNE.items():
        if hasattr(mod, k):
            setattr(mod, k, v)
    print("satark turn-taking: " + ", ".join(f"{k}={getattr(mod, k)}" for k in TUNE if hasattr(mod, k)), flush=True)
    try:
        asyncio.run(mod.main())
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
