#!/usr/bin/env node
/**
 * unify-background — 写真の背景をリファレンス画像(assets/background.png)に統一するCLI。
 *
 * OpenAI の画像編集API (gpt-image-1) に「被写体の写真」と「背景リファレンス画像」の
 * 2枚を渡し、被写体をそのままリファレンス背景の上に合成した画像を生成します。
 *
 * 使い方:
 *   node src/unify-background.mjs <入力ファイル|入力フォルダ> [オプション]
 *
 * 必要な環境変数:
 *   OPENAI_API_KEY  … OpenAIのAPIキー(.env ファイルにも書けます)
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const DEFAULT_BACKGROUND = path.join(process.cwd(), "assets", "background.png");
const DEFAULT_OUT_DIR = path.join(process.cwd(), "output");
const SUPPORTED_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);

const DEFAULT_PROMPT = `Composite task with two input images.
The FIRST image contains the subject. The SECOND image is the reference background (a gray hobby-workshop studio table).
Place the subject from the first image onto the reference background from the second image.
Rules:
- Keep the subject 100% faithful: same shape, colors, textures, markings and details. Do not redesign it.
- Replace the subject's original background entirely with the second image's background.
- Keep the reference background's composition, lighting and camera angle as-is.
- Center the subject on the round table area, at a natural size.
- Match the lighting of the reference scene and add a soft, realistic contact shadow under the subject.
- Photorealistic result, no added text, no watermark, no extra objects.`;

function loadDotEnv() {
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let value = m[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

function usage() {
  console.log(`背景統一ツール (OpenAI gpt-image-1)

使い方:
  node src/unify-background.mjs <入力ファイル|入力フォルダ> [オプション]

オプション:
  -b, --background <path>  背景リファレンス画像 (既定: assets/background.png)
  -o, --out <path>         出力先。入力がファイルなら出力ファイル名、
                           フォルダなら出力フォルダ (既定: output/)
  -s, --size <size>        出力サイズ: 1024x1024 | 1536x1024 | 1024x1536 | auto
                           (既定: 1024x1024)
  -q, --quality <q>        low | medium | high | auto (既定: high)
  -p, --prompt <text>      合成指示に追記する文章 (例: "被写体を少し左に配置")
  -h, --help               このヘルプを表示

例:
  node src/unify-background.mjs photos/model-kit.jpg
  node src/unify-background.mjs photos/ -o unified/ -q medium
`);
}

function parseArgs(argv) {
  const opts = {
    input: null,
    background: DEFAULT_BACKGROUND,
    out: null,
    size: "1024x1024",
    quality: "high",
    extraPrompt: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case "-h":
      case "--help":
        usage();
        process.exit(0);
        break;
      case "-b":
      case "--background":
        opts.background = argv[++i];
        break;
      case "-o":
      case "--out":
        opts.out = argv[++i];
        break;
      case "-s":
      case "--size":
        opts.size = argv[++i];
        break;
      case "-q":
      case "--quality":
        opts.quality = argv[++i];
        break;
      case "-p":
      case "--prompt":
        opts.extraPrompt = argv[++i];
        break;
      default:
        if (a.startsWith("-")) {
          console.error(`不明なオプションです: ${a}`);
          process.exit(1);
        }
        if (opts.input) {
          console.error("入力は1つだけ指定してください。");
          process.exit(1);
        }
        opts.input = a;
    }
  }
  return opts;
}

function mimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "application/octet-stream";
}

function fileToBlob(filePath) {
  return new Blob([fs.readFileSync(filePath)], { type: mimeType(filePath) });
}

async function editImage({ subjectPath, backgroundPath, prompt, size, quality, apiKey }) {
  const form = new FormData();
  form.append("model", "gpt-image-1");
  form.append("prompt", prompt);
  form.append("size", size);
  form.append("quality", quality);
  form.append("input_fidelity", "high");
  form.append("n", "1");
  form.append("image[]", fileToBlob(subjectPath), path.basename(subjectPath));
  form.append("image[]", fileToBlob(backgroundPath), path.basename(backgroundPath));

  const res = await fetch("https://api.openai.com/v1/images/edits", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`APIエラー (HTTP ${res.status}): ${body}`);
  }

  const json = await res.json();
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error(`APIの応答に画像が含まれていません: ${JSON.stringify(json).slice(0, 500)}`);
  }
  return Buffer.from(b64, "base64");
}

function collectInputs(inputPath) {
  const stat = fs.statSync(inputPath);
  if (stat.isFile()) return [inputPath];
  if (stat.isDirectory()) {
    return fs
      .readdirSync(inputPath)
      .filter((f) => SUPPORTED_EXT.has(path.extname(f).toLowerCase()))
      .sort()
      .map((f) => path.join(inputPath, f));
  }
  return [];
}

async function main() {
  loadDotEnv();
  const opts = parseArgs(process.argv.slice(2));

  if (!opts.input) {
    usage();
    process.exit(1);
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error(
      "環境変数 OPENAI_API_KEY が設定されていません。\n" +
        "  export OPENAI_API_KEY=sk-... を実行するか、リポジトリ直下の .env に\n" +
        "  OPENAI_API_KEY=sk-... と書いてください。"
    );
    process.exit(1);
  }

  if (!fs.existsSync(opts.input)) {
    console.error(`入力が見つかりません: ${opts.input}`);
    process.exit(1);
  }
  if (!fs.existsSync(opts.background)) {
    console.error(
      `背景リファレンス画像が見つかりません: ${opts.background}\n` +
        "統一したい背景画像を assets/background.png として保存してください。\n" +
        "(別の場所にある場合は --background <path> で指定できます)"
    );
    process.exit(1);
  }

  const inputs = collectInputs(opts.input);
  if (inputs.length === 0) {
    console.error(`処理対象の画像 (${[...SUPPORTED_EXT].join(", ")}) が見つかりません。`);
    process.exit(1);
  }

  const inputIsFile = fs.statSync(opts.input).isFile();
  const outDir = inputIsFile
    ? opts.out
      ? path.dirname(path.resolve(opts.out))
      : DEFAULT_OUT_DIR
    : path.resolve(opts.out ?? DEFAULT_OUT_DIR);
  fs.mkdirSync(outDir, { recursive: true });

  const prompt = opts.extraPrompt
    ? `${DEFAULT_PROMPT}\nAdditional instructions: ${opts.extraPrompt}`
    : DEFAULT_PROMPT;

  console.log(`背景リファレンス: ${opts.background}`);
  console.log(`処理する画像: ${inputs.length}枚\n`);

  let ok = 0;
  let failed = 0;
  for (const [i, subjectPath] of inputs.entries()) {
    const outPath =
      inputIsFile && opts.out
        ? path.resolve(opts.out)
        : path.join(outDir, `${path.parse(subjectPath).name}-unified.png`);
    process.stdout.write(`[${i + 1}/${inputs.length}] ${path.basename(subjectPath)} ... `);
    try {
      const png = await editImage({
        subjectPath,
        backgroundPath: opts.background,
        prompt,
        size: opts.size,
        quality: opts.quality,
        apiKey,
      });
      fs.writeFileSync(outPath, png);
      console.log(`OK → ${outPath}`);
      ok++;
    } catch (err) {
      console.log("失敗");
      console.error(`  ${err.message}`);
      failed++;
    }
  }

  console.log(`\n完了: 成功 ${ok}枚 / 失敗 ${failed}枚`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
