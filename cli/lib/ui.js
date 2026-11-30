const readline = require("readline");

const useColour = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (useColour ? `\x1b[${code}m${text}\x1b[0m` : String(text));

const colour = {
  green: paint(32),
  red: paint(31),
  yellow: paint(33),
  dim: paint(2),
  bold: paint(1),
};

/**
 * Ask before a change. `--yes` answers for scripts. Without a terminal
 * and without `--yes`, the answer is no, so nothing changes by accident.
 */
async function confirm(question, { yes } = {}) {
  if (yes) return true;
  if (!process.stdin.isTTY) {
    console.log(colour.yellow(`${question} Skipped: pass --yes to apply without a terminal.`));
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await new Promise((resolve) => rl.question(`${question} [y/N] `, resolve));
  rl.close();
  return /^y(es)?$/i.test(answer.trim());
}

/** Print added and removed lines for a text change. */
function printChange(file, before, after) {
  console.log(colour.bold(file));
  const old = before === null ? [] : before.split("\n");
  const next = after.split("\n");
  let start = 0;
  while (start < old.length && start < next.length && old[start] === next[start]) start++;
  let endOld = old.length - 1;
  let endNew = next.length - 1;
  while (endOld >= start && endNew >= start && old[endOld] === next[endNew]) {
    endOld--;
    endNew--;
  }
  for (let i = start; i <= endOld; i++) console.log(colour.red(`- ${old[i]}`));
  for (let i = start; i <= endNew; i++) console.log(colour.green(`+ ${next[i]}`));
}

/** Print rows as aligned columns. */
function printTable(rows) {
  if (!rows.length) return;
  const widths = rows[0].map((_, col) => Math.max(...rows.map((row) => String(row[col]).length)));
  for (const row of rows) {
    console.log(
      row
        .map((cell, col) => (col === row.length - 1 ? String(cell) : String(cell).padEnd(widths[col])))
        .join("  ")
    );
  }
}

const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

module.exports = { colour, confirm, printChange, printTable, plural };
