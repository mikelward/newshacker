// @vitest-environment node
// Pins what keeps ci.yml's trusted `lanes` status from being forged: under
// pull_request_target a job that runs the pull request's code must hold no
// secret, and every checkout must name the merge ref (the default is main's
// tip, so a missing one would test main and pass). Neither mistake turns a
// job red.

import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const workflow = readFileSync(fileURLToPath(new URL('./workflows/ci.yml', import.meta.url)), 'utf8');
const jobs = new Map(
  workflow
    .slice(workflow.indexOf('\njobs:\n') + 6)
    .split(/\n(?= {2}[\w-]+:\n)/)
    .map((block): [string, string] => [block.match(/^\s*([\w-]+):\n/)?.[1] ?? '', block])
    .filter(([name]) => name !== ''),
);

it("only init and finalize read the lanes App's key, and only from main's copy", () => {
  const holders = [...jobs].filter(([, block]) => /secrets\.|environment:/.test(block));
  expect(holders.map(([name]) => name)).toEqual(['init', 'finalize']);
  for (const [, block] of holders) {
    expect(block).toMatch(/\n {4}environment: lanes\n/);
    expect(block).toMatch(/\n {4}if: .*github\.ref == 'refs\/heads\/main'/);
    expect(block).not.toMatch(/\n +(- )?run:/);
  }
});

it("every checkout of this repository names the pull request's merge ref", () => {
  const checkouts = workflow.split(/uses: actions\/checkout@/).slice(1).map((s) => s.split(/\n {6}- |\n\n/)[0]);
  expect(checkouts.length).toBeGreaterThan(0);
  for (const checkout of checkouts) {
    if (/repository: /.test(checkout)) continue;
    expect(checkout).toMatch(/ref: \$\{\{ .*format\('refs\/pull\/\{0\}\/merge'/);
  }
});

it('finalize publishes a verdict however the jobs it reports on ended', () => {
  const finalize = jobs.get('finalize') ?? '';
  expect(finalize).toMatch(/\n {4}if: \$\{\{ !cancelled\(\) && /);
  expect(finalize).toMatch(/\n {10}mode: gate\n/);
  const needs = finalize.match(/\n {4}needs: \[(.*)\]\n/)?.[1].split(', ') ?? [];
  expect(needs.sort()).toEqual([...jobs.keys()].filter((name) => name !== 'finalize').sort());
  // The heavy jobs' results reach the verdict; one left out could fail unseen.
  for (const name of needs.filter((n) => n !== 'init' && n !== 'classify')) {
    expect(finalize).toContain(`${name}=\${{ needs.${name}.result }}`);
  }
});

it("a pull request starts one run, from main's copy of this file", () => {
  expect(workflow).toMatch(/^ {2}pull_request_target:$/m);
  expect(workflow).not.toMatch(/^ {2}pull_request:/m);
});
