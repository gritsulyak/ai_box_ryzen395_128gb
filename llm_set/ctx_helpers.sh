#!/usr/bin/env bash
# Shared helper sourced by per-model launchers.
# Reads <model>/.ctx unless CTX is already set explicitly in the environment.
load_saved_ctx() {
  local root="$1"
  local var="${2:-CTX}"
  local default="${3:-262144}"
  local saved

  if [ -z "${!var:-}" ] && [ -r "$root/.ctx" ]; then
    saved="$(tr -d '[:space:]' < "$root/.ctx" || true)"
    case "$saved" in
      ''|*[!0-9]*) ;;
      *) printf -v "$var" '%s' "$saved" ;;
    esac
  fi
  if [ -z "${!var:-}" ]; then
    printf -v "$var" '%s' "$default"
  fi
}
