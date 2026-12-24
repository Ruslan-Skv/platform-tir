/**
 * Подсчёт строк кода проекта через cloc (devDependency в backend/ и frontend/).
 * Считает только отслеживаемые git файлы и только исходные языки — без сгенерированных
 * и сторонних файлов. Один и тот же счёт используют `npm run loc`, CI (образ backend)
 * и дашборд админки (GET admin/project-stats).
 *
 *   node scripts/count-loc.mjs                 # весь репозиторий, таблица по языкам
 *   node scripts/count-loc.mjs backend         # пути относительно cwd; без путей — весь репозиторий
 *   node scripts/count-loc.mjs --by-file       # прочие опции cloc передаются как есть
 *   node scripts/count-loc.mjs --json          # JSON-отчёт cloc (по языкам + SUM)
 *   node scripts/count-loc.mjs --total         # только число строк кода
 *   node scripts/count-loc.mjs --everything    # все языки, которые распознаёт cloc
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

/** Языки, которые считаем кодом проекта. JSON, Markdown, HTML, SVG/XML и Text — данные, документация и разметка. */
const SOURCE_LANGUAGES = [
  "TypeScript",
  "JavaScript",
  "CSS",
  "SQL",
  "Prisma Schema",
  "Bourne Shell",
  "Dockerfile",
  "YAML",
];

/** Отслеживаемые в git каталоги, которые не являются кодом проекта: отчёты тестов, распакованные архивы, сторонние копии. */
const EXCLUDED_DIRS = [
  "playwright-report",
  "test-results",
  "workbox",
  ".tmp-category-import",
  ".tmp-tests-docx",
  ".zcode",
  ".cursor",
];

const OWN_FLAGS = new Set(["--json", "--total", "--everything"]);

const USAGE = `Подсчёт строк кода проекта (cloc, только отслеживаемые git файлы)

  node scripts/count-loc.mjs [путь...] [опции]

    путь...       каталоги или файлы относительно текущего каталога; по умолчанию — весь репозиторий
    --json        JSON-отчёт cloc (по языкам + SUM)
    --total       только число строк кода
    --everything  все языки, которые распознаёт cloc (по умолчанию — только исходные)
    --by-file     и другие опции cloc передаются как есть`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** Скрипт cloc из node_modules: ищем в cwd, в корне и в обоих пакетах — обёртку зовут из любого места. */
function findClocScript() {
  const require = createRequire(path.join(process.cwd(), "package.json"));
  for (const dir of [
    process.cwd(),
    root,
    path.join(root, "backend"),
    path.join(root, "frontend"),
  ]) {
    try {
      const pkgPath = require.resolve("cloc/package.json", { paths: [dir] });
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      const script = path.join(path.dirname(pkgPath), pkg.bin.cloc);
      if (fs.existsSync(script)) return script;
    } catch {
      /* здесь cloc не установлен — ищем дальше */
    }
  }
  return null;
}

/**
 * perl нужен для запуска cloc. В Windows он идёт в составе Git for Windows,
 * но в PATH из IDE его часто нет — тогда берём из каталога установки Git.
 */
function findPerl() {
  if (spawnSync("perl", ["-e", "exit 0"], { windowsHide: true }).status === 0)
    return "perl";
  if (process.platform !== "win32") return null;

  const execPath = spawnSync("git", ["--exec-path"], {
    encoding: "utf8",
    shell: true,
    windowsHide: true,
  });
  const candidates = [
    execPath.status === 0 &&
      path.resolve(execPath.stdout.trim(), "..", "..", ".."),
    "C:\\Program Files\\Git",
    "C:\\Program Files (x86)\\Git",
    path.join(process.env.LOCALAPPDATA || "", "Programs", "Git"),
  ];
  const gitDir = candidates.find(
    (dir) => dir && fs.existsSync(path.join(dir, "usr", "bin", "perl.exe")),
  );
  if (!gitDir) return null;

  // cloc сам вызывает git (перечисление файлов) — ему тоже нужен каталог Git в PATH
  process.env.PATH = `${path.join(gitDir, "cmd")}${path.delimiter}${process.env.PATH || ""}`;
  return path.join(gitDir, "usr", "bin", "perl.exe");
}

function isOnPath(command) {
  const which = process.platform === "win32" ? "where" : "which";
  return (
    spawnSync(which, [command], { shell: true, windowsHide: true }).status === 0
  );
}

function runCloc(clocArgs, capture) {
  const opts = {
    cwd: process.cwd(),
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  };
  const stdio = capture ? ["ignore", "pipe", "pipe"] : "inherit";

  const script = findClocScript();
  if (script) {
    const perl = findPerl();
    if (!perl) {
      fail(
        "perl не найден — он нужен для запуска cloc. В Windows perl входит в Git for Windows " +
          "(C:\\Program Files\\Git\\usr\\bin\\perl.exe); проверьте установку Git.",
      );
    }
    return spawnSync(perl, [script, ...clocArgs], { ...opts, stdio });
  }

  // cloc из npm не установлен — подойдёт системный (apt install cloc, npm i -g cloc)
  if (!isOnPath("cloc")) {
    fail(
      "cloc не найден. Выполните npm install в backend/ или frontend/ (cloc — там devDependency).",
    );
  }
  const quote = (s) => `"${s.replace(/(["\\$`])/g, "\\$1")}"`;
  return spawnSync(["cloc", ...clocArgs].map(quote).join(" "), {
    ...opts,
    stdio,
    shell: true,
  });
}

/** cloc пишет на stdout только JSON, но на случай служебных строк берём от первой «{». */
function parseJson(stdout) {
  const start = stdout.indexOf("{");
  if (start === -1) return {};
  return JSON.parse(stdout.slice(start));
}

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(USAGE);
  process.exit(0);
}

const own = new Set(args.filter((arg) => OWN_FLAGS.has(arg)));
const passthrough = args.filter((arg) => !OWN_FLAGS.has(arg));
if (own.has("--json") && own.has("--total")) {
  fail("--json и --total нельзя сочетать: это два разных формата вывода.");
}

const clocArgs = ["--vcs=git", `--exclude-dir=${EXCLUDED_DIRS.join(",")}`];
if (!own.has("--everything")) {
  clocArgs.push(`--include-lang=${SOURCE_LANGUAGES.join(",")}`);
}
clocArgs.push(...passthrough.filter((arg) => arg.startsWith("-")));
const paths = passthrough.filter((arg) => !arg.startsWith("-"));
// git из-под cloc вызывается через sh — обратные слэши в пути Windows он трактует как экранирование
clocArgs.push(...(paths.length > 0 ? paths : [root.replace(/\\/g, "/")]));
if (own.size > 0) clocArgs.push("--json");

const result = runCloc(clocArgs, own.size > 0);
if (result.error) fail(`Не удалось запустить cloc: ${result.error.message}`);
if (result.status !== 0) {
  if (result.stderr) process.stderr.write(result.stderr);
  process.exit(result.status ?? 1);
}
if (own.size === 0) process.exit(0);

const report = parseJson(result.stdout);
if (own.has("--total")) {
  console.log(report.SUM?.code ?? 0);
} else {
  console.log(JSON.stringify(report, null, 2));
}
