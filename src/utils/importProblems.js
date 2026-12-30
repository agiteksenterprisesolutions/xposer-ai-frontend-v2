// src/utils/importProblems.js

/**
 * Problems in file order: sheets in the order they first appear, rows in
 * order within each sheet (the server groups them by check, not by row).
 */
export const sortProblems = (problems = []) => {
  const sheetOrder = new Map();
  problems.forEach((p) => {
    const sheet = p.sheet || '';
    if (!sheetOrder.has(sheet)) sheetOrder.set(sheet, sheetOrder.size);
  });
  return problems
    .map((problem, index) => ({ problem, index }))
    .sort(
      (a, b) =>
        sheetOrder.get(a.problem.sheet || '') - sheetOrder.get(b.problem.sheet || '') ||
        (a.problem.row ?? -1) - (b.problem.row ?? -1) ||
        a.index - b.index,
    )
    .map(({ problem }) => problem);
};
