#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DSH_BIN="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
export DSH_HOME="${PROJECT_DIR}/.dsh-sandbox"
SANDBOX_STUDY="${PROJECT_DIR}/.sandbox-study"
PROFILE_NAME="study-clean"
PORT="${STUDY_DSH_PORT:-${ZIKAO_DSH_PORT:-3456}}"

if [ ! -x "$DSH_BIN" ]; then
  echo "[ERROR] 未找到 DeepSeek Harness CLI: $DSH_BIN" >&2
  exit 1
fi

mkdir -p "$DSH_HOME" "$SANDBOX_STUDY"
export STUDY_WORKBENCH_ROOT="$SANDBOX_STUDY"

if [ ! -d "${DSH_HOME}/profiles/${PROFILE_NAME}" ]; then
  echo "[1/3] 初始化 100% 纯净 DSH 沙盒 Profile: ${PROFILE_NAME}"
  "$DSH_BIN" "$PROFILE_NAME" --from-default-profile web --dump-config >/dev/null
fi

echo "[2/3] 链接本地 dsh-study-workbench 插件到纯净沙盒..."
"$DSH_BIN" plugin --profile "$PROFILE_NAME" add "link:${PROJECT_DIR}"

echo "[3/3] 启动纯净 DSH 沙盒 Web UI -> http://127.0.0.1:${PORT}"
echo "      DSH_HOME=${DSH_HOME}"
echo "      STUDY_WORKBENCH_ROOT=${STUDY_WORKBENCH_ROOT}"
exec "$DSH_BIN" --profile "$PROFILE_NAME" --host 127.0.0.1 --port "$PORT" --no-open
