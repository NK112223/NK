#!/usr/bin/env bash
# meshy.sh — Meshy AI REST APIをチャット/ターミナルから直接叩くヘルパー
#
# 使い方:
#   scripts/meshy.sh balance                          残高確認（無料）
#   scripts/meshy.sh text3d "prompt text"             Text-to-3D プレビュー生成（クレジット消費）
#   scripts/meshy.sh refine <preview_task_id>         プレビューをリファイン（クレジット消費）
#   scripts/meshy.sh image3d <画像URL|ローカルファイル>  Image-to-3D 生成（クレジット消費）
#   scripts/meshy.sh status <task_id> [text3d|image3d] タスク状態確認（無料）
#   scripts/meshy.sh download <task_id> [text3d|image3d] [出力先dir]
#                                                     モデル一式をローカル保存（無料）
#
# キーは環境変数 MESHY_API_KEY か、リポジトリ直下の .env から読む。
#
# 運用ルール（重要）:
#   1. 探索・引き直しはWeb UIで。APIは1コールごとに必ずクレジット消費。
#   2. API生成物は3日で自動削除。生成→即 download を1セットにする。

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -z "${MESHY_API_KEY:-}" && -f "$REPO_ROOT/.env" ]]; then
  # shellcheck disable=SC1091
  source "$REPO_ROOT/.env"
fi
if [[ -z "${MESHY_API_KEY:-}" ]]; then
  echo "ERROR: MESHY_API_KEY が未設定。環境変数か $REPO_ROOT/.env に設定してください。" >&2
  exit 1
fi

API="https://api.meshy.ai/openapi"
AUTH=(-H "Authorization: Bearer $MESHY_API_KEY")

endpoint_for() {
  case "${1:-text3d}" in
    text3d)  echo "$API/v2/text-to-3d" ;;
    image3d) echo "$API/v1/image-to-3d" ;;
    *) echo "ERROR: 不明なタスク種別 '$1'（text3d|image3d）" >&2; exit 1 ;;
  esac
}

cmd="${1:-}"
case "$cmd" in
  balance)
    curl -sS "${AUTH[@]}" "$API/v1/balance" | jq .
    ;;

  text3d)
    prompt="${2:?プロンプトを指定してください}"
    curl -sS -X POST "${AUTH[@]}" -H "Content-Type: application/json" \
      "$API/v2/text-to-3d" \
      -d "$(jq -n --arg p "$prompt" '{mode:"preview", prompt:$p, art_style:"sculpture", should_remesh:true}')" | jq .
    echo "→ 返ってきた result (task_id) を控えて: status / refine / download に使う" >&2
    ;;

  refine)
    preview_id="${2:?preview_task_id を指定してください}"
    curl -sS -X POST "${AUTH[@]}" -H "Content-Type: application/json" \
      "$API/v2/text-to-3d" \
      -d "$(jq -n --arg id "$preview_id" '{mode:"refine", preview_task_id:$id}')" | jq .
    ;;

  image3d)
    src="${2:?画像URLかローカルファイルを指定してください}"
    if [[ -f "$src" ]]; then
      mime=$(file -b --mime-type "$src")
      image_url="data:$mime;base64,$(base64 -w0 "$src")"
    else
      image_url="$src"
    fi
    curl -sS -X POST "${AUTH[@]}" -H "Content-Type: application/json" \
      "$API/v1/image-to-3d" \
      -d "$(jq -n --arg u "$image_url" '{image_url:$u, should_remesh:true, should_texture:false}')" | jq .
    echo "→ ガレキ用途は should_texture:false（テクスチャ不要・手塗り前提）" >&2
    ;;

  status)
    task_id="${2:?task_id を指定してください}"
    ep=$(endpoint_for "${3:-text3d}")
    curl -sS "${AUTH[@]}" "$ep/$task_id" | jq '{id, status, progress, model_urls, thumbnail_url, task_error}'
    ;;

  download)
    task_id="${2:?task_id を指定してください}"
    ep=$(endpoint_for "${3:-text3d}")
    outdir="${4:-$REPO_ROOT/meshy-output/$task_id}"
    mkdir -p "$outdir"
    json=$(curl -sS "${AUTH[@]}" "$ep/$task_id")
    st=$(jq -r '.status' <<<"$json")
    if [[ "$st" != "SUCCEEDED" ]]; then
      echo "ERROR: status=$st — 完了後に再実行してください" >&2
      jq '{status, progress, task_error}' <<<"$json" >&2
      exit 1
    fi
    jq -r '.model_urls | to_entries[] | "\(.key)\t\(.value)"' <<<"$json" | while IFS=$'\t' read -r fmt url; do
      [[ -z "$url" || "$url" == "null" ]] && continue
      echo "downloading $fmt ..."
      curl -sSL "$url" -o "$outdir/model.$fmt"
    done
    thumb=$(jq -r '.thumbnail_url // empty' <<<"$json")
    [[ -n "$thumb" ]] && curl -sSL "$thumb" -o "$outdir/thumbnail.png"
    jq . <<<"$json" > "$outdir/task.json"
    echo "保存完了: $outdir"
    ls -la "$outdir"
    ;;

  *)
    grep '^#' "$0" | head -20 | sed 's/^# \{0,1\}//'
    exit 1
    ;;
esac
