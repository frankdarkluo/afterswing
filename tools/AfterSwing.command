#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
python=${AFTERSWING_PYTHON:-python3}
if [ -z "${AFTERSWING_PYTHON:-}" ] && [ -x ../.venvs/vllm2026/bin/python ]; then
  python=../.venvs/vllm2026/bin/python
  case " $* " in
    *" --cuda "*) ;;
    *) set -- --threads 12 --pack-fp16 "$@" ;;
  esac
fi
exec "$python" -IBu backend/local/coach-local.py --app "$@"
