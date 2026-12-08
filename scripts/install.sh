#!/usr/bin/env bash
set -euo pipefail

workspace="${HOME}/Documents/deepseek-harness/default-workspace"
action=install
options=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --workspace)
      if [[ -z "${2:-}" ]]; then echo '--workspace requires a path.' >&2; exit 1; fi
      workspace="$2"
      shift
      ;;
    --rollback|--uninstall)
      if [[ "$action" != install ]]; then echo 'Choose either --rollback or --uninstall.' >&2; exit 1; fi
      action="${1#--}"
      ;;
    --skip-npm) options+=(--skip-npm) ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
  shift
done

if ! command -v node >/dev/null 2>&1; then
  echo 'Node.js 20 or newer is required.' >&2
  exit 1
fi
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec node "${script_dir}/install-runtime.mjs" "$workspace" "$action" "${options[@]}"
