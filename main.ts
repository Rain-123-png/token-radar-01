// Token Radar — the hand-in program for the token-radar-01 bounty.
//
// What it does, in order:
//   1. Finds the sealed DefiLlama snapshot (a file path, or a directory that
//      holds snapshot.json) and parses it with the model in lib/model.ts.
//   2. Scores every pre-token protocol and asks the model to sanity-check its
//      own board; a board the gate would refuse stops the run.
//   3. Writes board.json and data.js (the dashboard's data) to the output
//      directory, then mirrors this repo's dashboard/ and screenshots/ there.
//   4. Writes dossier.json last of all, through the vendored make.fun library,
//      because the scorer rebuilds it from the finished output and compares.
//
// The output directory is /output inside the grader's container; anywhere
// else, MAKEFUN_OUTPUT_DIR or --output names it. Node 22, standard library
// only, no network. The model is deterministic, so two runs of this program
// on the same snapshot write byte-identical output.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

// The scorer's caps, mirrored from the gate so the dossier call can pass them
// in one place: how much text, how many screenshots of what size, and how
// much dashboard the hand-in may carry.
const CAPS = {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
};

// Screenshot names the gate accepts: plain file names, nothing exotic.
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

const repoDir = fileURLToPath(new URL('.', import.meta.url));

/** One `--flag value` or `--flag=value` from the command line, else fallback. */
function flagValue(flag: string, fallback: string): string {
  const argv = process.argv;
  const at = argv.indexOf(`--${flag}`);
  if (at !== -1 && argv[at + 1] !== undefined) return argv[at + 1]!;
  const joined = argv.find((a) => a.startsWith(`--${flag}=`));
  return joined === undefined ? fallback : joined.slice(flag.length + 3);
}

/** Stop the run with a message on stderr and the given exit code. */
function die(code: number, message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(code);
}

/**
 * Mirror the regular files of one directory into another, skipping dotfiles.
 * Returns the names copied, in directory order.
 */
function mirrorDir(from: string, to: string): string[] {
  if (!fs.existsSync(from)) return [];
  fs.mkdirSync(to, { recursive: true });
  const names: string[] = [];
  for (const name of fs.readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const src = path.join(from, name);
    if (!fs.statSync(src).isFile()) continue;
    fs.copyFileSync(src, path.join(to, name));
    names.push(name);
  }
  return names;
}

function main(): void {
  // Where the snapshot lives: --input may name the JSON file itself or the
  // directory holding it; with no flag the grader's /input mount is assumed.
  const inputArg = flagValue('input', '/input');
  const snapshotFile = inputArg.endsWith('.json') ? inputArg : path.join(inputArg, 'snapshot.json');
  if (!fs.existsSync(snapshotFile)) {
    die(2, `no snapshot at ${snapshotFile}: pass --input <snapshot.json|directory> or mount the sealed /input`);
  }
  const outDir = flagValue('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

  // Score the snapshot, and let the model veto a board the gate would refuse
  // before anything is written.
  const snapshot = parseSnapshot(fs.readFileSync(snapshotFile, 'utf8'));
  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) die(1, `the model wrote a board the gate refuses: ${issue}`);

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
  fs.writeFileSync(path.join(outDir, 'data.js'), dataScript(radar));

  mirrorDir(path.join(repoDir, 'dashboard'), path.join(outDir, 'dashboard'));
  const shots = mirrorDir(path.join(repoDir, 'screenshots'), path.join(outDir, 'screenshots'));
  if (shots.length < 3) {
    die(1, `screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view`);
  }
  for (const name of shots) {
    if (!SHOT_NAME.test(name)) die(1, `screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters`);
  }

  // Last write of the run: the dossier describes the finished output folder,
  // so it can only be built once everything else is in place.
  fs.writeFileSync(path.join(outDir, 'dossier.json'), buildDossier(outDir, CAPS));

  process.stdout.write(
    `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
      `token radar: wrote ${path.join(outDir, 'board.json')}, ${path.join(outDir, 'data.js')}, ${path.join(outDir, 'dashboard')} (3 files), ${path.join(outDir, 'screenshots')} (${shots.length} images) and ${path.join(outDir, 'dossier.json')}\n`,
  );
}

main();
