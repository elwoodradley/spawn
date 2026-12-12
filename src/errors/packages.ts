/**
 * Which package installs which module. The import name and the name on PyPI
 * differ for a few very common libraries (`import cv2` comes from
 * `opencv-python`); everything else installs under its own name.
 */

const KNOWN: Readonly<Record<string, string>> = {
  cv2: "opencv-python",
  sklearn: "scikit-learn",
  PIL: "pillow",
  yaml: "pyyaml",
  bs4: "beautifulsoup4",
  dotenv: "python-dotenv",
  skimage: "scikit-image",
  attr: "attrs",
  Crypto: "pycryptodome",
  dateutil: "python-dateutil",
  "google.protobuf": "protobuf",
  serial: "pyserial",
  usb: "pyusb",
  wx: "wxPython",
  gi: "PyGObject",
  Levenshtein: "python-Levenshtein",
  MySQLdb: "mysqlclient",
  psycopg2: "psycopg2-binary",
  jwt: "PyJWT",
  docx: "python-docx",
  pptx: "python-pptx",
  fitz: "PyMuPDF",
  OpenSSL: "pyOpenSSL",
  websocket: "websocket-client",
  telegram: "python-telegram-bot",
  win32api: "pywin32",
  tensorflow: "tensorflow",
  torch: "torch",
  torchvision: "torchvision",
  torchaudio: "torchaudio",
  jax: "jax",
  jaxlib: "jaxlib",
  numpy: "numpy",
  pandas: "pandas",
  scipy: "scipy",
  matplotlib: "matplotlib",
  seaborn: "seaborn",
  plotly: "plotly",
  tqdm: "tqdm",
  requests: "requests",
  transformers: "transformers",
  datasets: "datasets",
  lightning: "lightning",
  pytorch_lightning: "pytorch-lightning",
  xgboost: "xgboost",
  lightgbm: "lightgbm",
  catboost: "catboost",
  statsmodels: "statsmodels",
  nltk: "nltk",
  spacy: "spacy",
  gensim: "gensim",
  networkx: "networkx",
  sympy: "sympy",
  polars: "polars",
  openpyxl: "openpyxl",
  xlrd: "xlrd",
  gymnasium: "gymnasium",
  gym: "gym",
  wandb: "wandb",
  tensorboard: "tensorboard",
  keras: "keras",
  flask: "flask",
  fastapi: "fastapi",
  django: "django",
  streamlit: "streamlit",
  ipython: "ipython",
  IPython: "ipython",
  h5py: "h5py",
  tables: "tables",
  pyarrow: "pyarrow",
  numba: "numba",
  einops: "einops",
  timm: "timm",
  accelerate: "accelerate",
  safetensors: "safetensors",
  huggingface_hub: "huggingface-hub",
  imageio: "imageio",
  librosa: "librosa",
  soundfile: "soundfile",
};

/** Modules that ship with Python itself: installing will not help. */
const STDLIB = new Set([
  "tkinter",
  "_tkinter",
  "sqlite3",
  "_sqlite3",
  "ssl",
  "_ssl",
  "lzma",
  "_lzma",
  "bz2",
  "_bz2",
  "readline",
  "curses",
  "_curses",
  "ctypes",
  "_ctypes",
  "dbm",
  "distutils",
  "imp",
  "asynchat",
  "asyncore",
  "smtpd",
]);

export interface PackageGuess {
  /** The top-level module Python could not find, e.g. `sklearn`. */
  module: string;
  /** What to install, or null when installing cannot help. */
  packageName: string | null;
  /** True when the name is in the table above, so the guess is certain. */
  known: boolean;
}

/**
 * Turn `No module named 'sklearn.linear_model'` into a package to install.
 * Dotted names are looked up longest-prefix first (`google.protobuf`), then by
 * their first segment. A name that is not in the table is guessed as itself,
 * but the card shows it as text rather than as an install button.
 */
export function packageFor(moduleName: string): PackageGuess {
  const parts = moduleName.split(".");
  for (let n = parts.length; n >= 1; n--) {
    const prefix = parts.slice(0, n).join(".");
    const hit = KNOWN[prefix];
    if (hit !== undefined) return { module: prefix, packageName: hit, known: true };
  }
  const top = parts[0] ?? moduleName;
  if (STDLIB.has(top)) return { module: top, packageName: null, known: true };
  return { module: top, packageName: top.replace(/_/g, "-"), known: false };
}

/**
 * Modules that come with Python and that a first project is most likely to
 * name a file after (`random.py`, `turtle.py`) or to misspell (`ramdom`).
 */
const STDLIB_COMMON = new Set([
  "random",
  "math",
  "turtle",
  "time",
  "datetime",
  "calendar",
  "string",
  "csv",
  "json",
  "os",
  "sys",
  "re",
  "statistics",
  "collections",
  "itertools",
  "functools",
  "pathlib",
  "shutil",
  "glob",
  "copy",
  "pickle",
  "decimal",
  "fractions",
  "typing",
  "types",
  "enum",
  "dataclasses",
  "queue",
  "socket",
  "email",
  "html",
  "http",
  "urllib",
  "logging",
  "unittest",
  "test",
  "code",
  "token",
  "numbers",
  "operator",
  "secrets",
  "select",
  "signal",
  "struct",
  "array",
  "abc",
  "io",
  "tkinter",
  "sqlite3",
  "threading",
  "subprocess",
  "argparse",
  "platform",
  "keyword",
  "textwrap",
  "webbrowser",
  "zipfile",
]);

/**
 * Is `name` a module that exists apart from the student's own files: one
 * that comes with Python, or a package in the table above? A file of the
 * student's with that name hides the real one.
 */
export function isRealModule(name: string): boolean {
  return STDLIB_COMMON.has(name) || STDLIB.has(name) || KNOWN[name] !== undefined;
}

/** Edit distance, stopping early once it is certain to exceed `max`. */
export function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const swap = (previous[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1);
      current.push(Math.min(swap, (previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1));
    }
    previous = current;
  }
  return previous[b.length] ?? max + 1;
}

/**
 * The real module a misspelled import most likely meant (`numpyy` is
 * `numpy`, `ramdom` is `random`), or null. Short names get no guess: three
 * letters are within two edits of too many things.
 */
export function closestModule(name: string): string | null {
  if (name.length < 4 || isRealModule(name)) return null;
  const max = name.length >= 6 ? 2 : 1;
  let best: string | null = null;
  let bestDistance = max + 1;
  for (const candidate of [...STDLIB_COMMON, ...Object.keys(KNOWN)]) {
    if (candidate.includes(".") || candidate.length < 4) continue;
    const d = candidate.toLowerCase() === name.toLowerCase() ? 0 : distance(name, candidate, max);
    if (d < bestDistance) {
      best = candidate;
      bestDistance = d;
    }
  }
  return best;
}
