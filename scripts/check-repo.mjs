import { execFileSync } from "node:child_process";

// Inspect the index, including files force-added despite .gitignore. Report
// filenames only so a failed check never prints matching lines in logs.
function git(...args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
}
const paths = git("ls-files", "--cached", "-z").split("\0").filter(Boolean);
const privatePath =
  /(^|\/)(?:\.local-data|\.superpowers|outputs|test-results|playwright-report|dist|node_modules|\.venv|\.idea|\.vscode|\.cache)(?:\/|$)|(?:^|\/)(?:\.mcp\.json.*|service-token|\.env(?:\.(?!example$).*)?)$|\.(?:(?:ascii|form)\.json|key|pem|p12|pfx|log)$|\.before-(?:ascii|form)-studio-/i;
const flagged = new Set(paths.filter((file) => privatePath.test(file)));
const patterns = [
  "[[:alpha:]]:[/\\\\]+(Users|Documents and Settings|nvm4w)[/\\\\]+",
  "/(Users|home)/[[:alnum:]_.-]+/",
  "[[:alnum:]_.+-]+@(gmail|hotmail|outlook|icloud|protonmail|yahoo)\\.[[:alpha:]]+",
  "-----BEGIN ([A-Z0-9]+ )?PRIVATE KEY-----",
  "(gh[pousr]_|github_pat_|sk-(proj-)?)[[:alnum:]_-]{20,}",
];
try {
  const hits = git(
    "grep",
    "--cached",
    "-I",
    "-l",
    "-z",
    "-i",
    "-E",
    ...patterns.flatMap((pattern) => ["-e", pattern]),
    "--",
    ".",
    ":!public/fonts/*-OFL.txt",
  );
  for (const file of hits.split("\0")) if (file) flagged.add(file);
} catch (error) {
  if (error.status !== 1) throw error;
}
if (flagged.size) {
  console.error(
    "Review these staged paths for local or private data:",
    ...flagged,
  );
  process.exitCode = 1;
} else
  console.log(
    "Checked " + paths.length + " tracked paths and scanned staged text.",
  );
