#!/usr/bin/env node
/**
 * unify-background — 写真の背景をリファレンス画像(assets/background.png)に統一するCLI。
 *
 * Google Gemini API の画像生成モデル「Nano Banana」(gemini-2.5-flash-image) に
 * 「被写体の写真」と「背景リファレンス画像」の2枚を渡し、
 * 被写体をそのままリファレンス背景の上に合成した画像を生成します。
 *
 * 使い方:
 *   node src/unify-background.mjs <入力ファイル|入力フォルダ> [オプション]
 *
 * 必要な環境変数:
 *   GEMINI_API_KEY  … Google AI Studio で発行したAPIキー(.env ファイルにも書けます)
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const MODEL = "gemini-2.5-flash-image";
const API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;
const DEFAULT_BACKGROUND = path.join(process.cwd(), "assets", "background.png");
const DEFAULT_OUT_DIR = path.join(process.cwd(), "output");
const SUPPORTED_EXT = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const ASPECT_RATIOS = new Set(["1:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"]);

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
  console.log(`背景統一ツール (Gemini / Nano Banana)

使い方:
  node src/unify-background.mjs <入力ファイル|入力フォルダ> [オプション]

オプション:
  -b, --background <path>  背景リファレンス画像 (既定: assets/background.png)
  -o, --out <path>         出力先。入力がファイルなら出力ファイル名、
                           フォルダなら出力フォルダ (既定: output/)
  -a, --aspect <ratio>     出力のアスペクト比: 1:1 | 3:2 | 2:3 | 4:3 | 3:4 |
                           16:9 | 9:16 など (既定: 1:1)
  -p, --prompt <text>      合成指示に追記する文章 (例: "被写体を少し左に配置")
  -h, --help               このヘルプを表示

例:
  node src/unify-background.mjs photos/model-kit.jpg
  node src/unify-background.mjs photos/ -o unified/
  node src/unify-background.mjs photos/kit.jpg -a 16:9 -p "subject slightly left"
`);
}

function parseArgs(argv) {
  const opts = {
    input: null,
    background: DEFAULT_BACKGROUND,
    out: null,
    aspect: "1:1",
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
      case "-a":
      case "--aspect":
        opts.aspect = argv[++i];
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

function imagePart(filePath) {
  return {
    inline_data: {
      mime_type: mimeType(filePath),
      data: fs.readFileSync(filePath).toString("base64"),
    },
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function editImage({ subjectPath, backgroundPath, prompt, aspect, apiKey }) {
  const body = JSON.stringify({
    contents: [
      {
        parts: [{ text: prompt }, imagePart(subjectPath), imagePart(backgroundPath)],
      },
    ],
    generationConfig: {
      imageConfig: { aspectRatio: aspect },
    },
  });

  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body,
    });

    if (res.status === 429 || res.status >= 500) {
      lastError = new Error(`APIエラー (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
      if (attempt < 3) {
        const wait = 2000 * 2 ** (attempt - 1);
        process.stdout.write(`リトライ(${wait / 1000}s待機) ... `);
        await sleep(wait);
        continue;
      }
      throw lastError;
    }

    if (!res.ok) {
      throw new Error(`APIエラー (HTTP ${res.status}): ${(await res.text()).slice(0, 500)}`);
    }

    const json = await res.json();
    const parts = json?.candidates?.[0]?.content?.parts ?? [];
    const image = parts.find((p) => p.inlineData?.data);
    if (image) {
      return {
        buffer: Buffer.from(image.inlineData.data, "base64"),
        mimeType: image.inlineData.mimeType ?? "image/png",
      };
    }
    const text = parts.find((p) => p.text)?.text;
    const finishReason = json?.candidates?.[0]?.finishReason;
    throw new Error(
      `APIの応答に画像が含まれていません (finishReason: ${finishReason ?? "不明"})` +
        (text ? ` — モデルの返答: ${text.slice(0, 300)}` : "")
    );
  }
  throw lastError;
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

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error(
      "環境変数 GEMINI_API_KEY が設定されていません。\n" +
        "  https://aistudio.google.com/ でAPIキーを発行し、リポジトリ直下の .env に\n" +
        "  GEMINI_API_KEY=... と書いてください。"
    );
    process.exit(1);
  }

  if (!ASPECT_RATIOS.has(opts.aspect)) {
    console.error(
      `対応していないアスペクト比です: ${opts.aspect}\n` +
        `  対応値: ${[...ASPECT_RATIOS].join(", ")}`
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

  console.log(`モデル: ${MODEL} (Nano Banana)`);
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
      const { buffer } = await editImage({
        subjectPath,
        backgroundPath: opts.background,
        prompt,
        aspect: opts.aspect,
        apiKey,
      });
      fs.writeFileSync(outPath, buffer);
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
