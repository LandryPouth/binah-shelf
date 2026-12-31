import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BEGIN, checkChecklist, END, generate, todoItems, writeChecklist } from './launch-checklist.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'scripts/launch-checklist.mjs');
const STORY = 'epics/epic-01-base/story-01-02-the-thing/story.md';

/** A throwaway repository: `files` maps a path to its lines; the checklist has its two markers. */
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'launch-checklist-'));
  const all = { 'docs/launch-checklist.md': ['# Checklist', '', BEGIN, END, '', '## Suite'], ...files };
  for (const [path, lines] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), `${lines.join('\n')}\n`);
  }
  return root;
}
const story = (...todo) => ['# Story 01-02 — La chose', '', '## Human to-do', '', ...todo, '', '## Result', '', '- [ ] not a to-do'];
const checklist = (root) => readFileSync(join(root, 'docs/launch-checklist.md'), 'utf8');

test('quotes a multi-line item as written, its continuation lines included', () => {
  const items = todoItems(story('- [ ] (before: deploy) First line', '      second line,', '', '      third after a blank.', '- [ ] (later) Next').join('\n'));
  assert.deepEqual(items, ['- [ ] (before: deploy) First line\n      second line,\n\n      third after a blank.', '- [ ] (later) Next']);
});

test('leaves ticked and declined lines out, and takes an unticked line under a ticked one', () => {
  const items = todoItems(story('- [x] (before: deploy) Done', '  - [ ] (before: deploy) Still open', '- [X] (later) Done', '- [~] (later) Declined').join('\n'));
  assert.deepEqual(items, ['- [ ] (before: deploy) Still open']);
});

test('reads nothing without a « ## Human to-do » section', () => {
  assert.deepEqual(todoItems('# Story\n\n## Tasks\n\n- [ ] a task\n\n## Human prerequisites\n\n- [ ] not this one\n'), []);
});

test('a heading quoted inside a sentence or a code block neither opens nor closes the section', () => {
  const text = [
    '## Decisions',
    'Write it under `## Human to-do` as one line.',
    '- [ ] a decision, not a to-do',
    '## Human to-do',
    '- [ ] (later) The end goes to `## Result` when done.',
    '```markdown',
    '## Result',
    '- [ ] an example',
    '```',
    '- [ ] (later) Still in the section',
    '## Result',
    '- [ ] not a to-do',
  ].join('\n');
  assert.deepEqual(todoItems(text), ['- [ ] (later) The end goes to `## Result` when done.', '- [ ] (later) Still in the section']);
});

test('orders before: deploy, then other tags, then untagged, each with its story', () => {
  const root = repo({
    'epics/epic-01-base/index.md': ['# Epic 01 — La base', '', '## Human to-do', '', '- [ ] Untagged of the epic', '- [ ] (before: deploy) Deploy of the epic'],
    [STORY]: story('- [ ] (later) Later of the story', '- [ ] (before: deploy) Deploy of the story'),
    'epics/epic-01-base/story-01-02-the-thing/tasks.md': ['# Tasks — Story 01-02', '', '## Human to-do', '', '- [ ] (before: merge) From tasks'],
  });
  const text = generate(root);
  const at = (needle) => {
    assert.ok(text.includes(needle), needle);
    return text.indexOf(needle);
  };
  assert.ok(at('### Avant la mise en ligne') < at('Deploy of the epic'));
  assert.ok(at('Deploy of the epic') < at('Deploy of the story'));
  assert.ok(at('Deploy of the story') < at('### Autres échéances'));
  assert.ok(at('### Autres échéances') < at('Later of the story'));
  assert.ok(at('From tasks') < at('### Sans échéance'));
  assert.ok(at('### Sans échéance') < at('Untagged of the epic'));
  assert.ok(text.includes('#### Epic 01 — La base ([index](../epics/epic-01-base/index.md))'));
  assert.ok(text.includes('#### 01-02 · La chose ([story](../epics/epic-01-base/story-01-02-the-thing/))'));
});

test('writes only between its markers, and the check passes on what it wrote', () => {
  const root = repo({ [STORY]: story('- [ ] (before: deploy) Buy the domain') });
  writeChecklist(root);
  assert.match(checklist(root), /^# Checklist\n[\s\S]*Buy the domain[\s\S]*\n## Suite\n$/);
  assert.equal(checkChecklist(root), null);
  const once = checklist(root);
  writeChecklist(root);
  assert.equal(checklist(root), once);
});

test('a missing line fails the check, naming the story, the line and the command', () => {
  const root = repo({ [STORY]: story('- [ ] (before: deploy) Buy the domain') });
  writeChecklist(root);
  writeFileSync(join(root, STORY), `${story('- [ ] (before: deploy) Buy the domain', '- [ ] (before: deploy) Pay the host').join('\n')}\n`);
  const problem = checkChecklist(root);
  assert.match(problem, /Run: node scripts\/launch-checklist\.mjs/);
  assert.match(problem, /Missing from the checklist \(1\):\n {2}01-02 · La chose: - \[ \] \(before: deploy\) Pay the host/);
  assert.doesNotMatch(problem, /Buy the domain/);
});

test('a line removed from its story, or ticked there, fails the check as no longer open', () => {
  const root = repo({ [STORY]: story('- [ ] (before: deploy) Buy the domain', '- [ ] (later) Old thing') });
  writeChecklist(root);
  writeFileSync(join(root, STORY), `${story('- [x] (later) Old thing', '- [ ] (before: deploy) Buy the domain').join('\n')}\n`);
  assert.match(checkChecklist(root), /No longer open in the stories \(1\):\n {2}01-02 · La chose: - \[ \] \(later\) Old thing/);
});

test('a checklist edited by hand inside the markers fails even with every line present', () => {
  const root = repo({ [STORY]: story('- [ ] (before: deploy) Buy the domain') });
  writeChecklist(root);
  writeFileSync(join(root, 'docs/launch-checklist.md'), checklist(root).replace('### Avant la mise en ligne', '### Autre titre'));
  assert.match(checkChecklist(root), /headings or their order/);
});

test('a checklist without its markers is refused, not overwritten', () => {
  const root = repo({ [STORY]: story('- [ ] (later) x'), 'docs/launch-checklist.md': ['# Checklist', 'by hand'] });
  assert.throws(() => writeChecklist(root), /markers/);
  assert.equal(checklist(root), '# Checklist\nby hand\n');
});

test('never copies an email address or a phone number into the checklist', () => {
  const root = repo({ [STORY]: story('- [ ] (later) Remove `test.seller@binah.local`, call +237 6 99 00 11 22, 00237 6 99 00 11 22, 00237699001122 or 699001122; keep `@binah/api`.') });
  writeChecklist(root);
  const text = checklist(root);
  assert.doesNotMatch(text, /binah\.local|237|699|00 11 22/);
  assert.match(text, /adresse email masquée/);
  assert.match(text, /numéro masqué/);
  assert.match(text, /`@binah\/api`/);
});

test('the command exits 1 on a stale checklist with --check, 0 once it has written it', () => {
  const root = repo({ [STORY]: story('- [ ] (before: deploy) Buy the domain') });
  const stale = spawnSync(process.execPath, [SCRIPT, '--check', '--root', root], { encoding: 'utf8' });
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /Run: node scripts\/launch-checklist\.mjs/);
  execFileSync(process.execPath, [SCRIPT, '--root', root]);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--check', '--root', root]).status, 0);
  assert.equal(spawnSync(process.execPath, [SCRIPT, '--chek', '--root', root]).status, 2);
});

test('a bullet without a checkbox under « ## Human to-do » is named by file and line, not dropped', () => {
  const root = repo({
    [STORY]: story('- [ ] (later) An action', '  - a detail of it', '', '- (before: deploy) Forgotten box', '1. not a bullet', '```', '- in a code block', '```'),
  });
  writeChecklist(root);
  const problem = checkChecklist(root);
  assert.match(problem, /Bullets without a checkbox under « ## Human to-do » \(2\):\n {2}epics\/epic-01-base\/story-01-02-the-thing\/story\.md:8: - \(before: deploy\) Forgotten box\n {2}epics\/epic-01-base\/story-01-02-the-thing\/story\.md:9: 1\. not a bullet/);
  assert.doesNotMatch(problem, /a detail of it|in a code block|no longer matches/);
});

test('the command names a bullet without a checkbox: exit 1 with --check, a warning when it writes', () => {
  const root = repo({ [STORY]: story('- Call +237 699001122') });
  const written = spawnSync(process.execPath, [SCRIPT, '--root', root], { encoding: 'utf8' });
  assert.equal(written.status, 0);
  assert.match(written.stderr, /story\.md:5: - Call \(numéro masqué\)/);
  const checked = spawnSync(process.execPath, [SCRIPT, '--check', '--root', root], { encoding: 'utf8' });
  assert.equal(checked.status, 1);
  assert.match(checked.stderr, /story\.md:5:/);
});

test('a numbered item under « ## Human to-do » is named, with or without a box, unless it details a checkbox item', () => {
  const root = repo({ [STORY]: story('- [ ] (later) An action', '  1. a step of it', '', '1. (before: deploy) Pay', '2) [ ] Buy') });
  writeChecklist(root);
  const problem = checkChecklist(root);
  assert.match(problem, /Bullets without a checkbox under « ## Human to-do » \(2\):\n.*story\.md:8: 1\. \(before: deploy\) Pay\n.*story\.md:9: 2\) \[ \] Buy/);
  assert.doesNotMatch(problem, /a step of it/);
});

test('a heading that nearly says « ## Human to-do » is named, not skipped', () => {
  for (const heading of ['## Human to-dos', '### Human to-do', '## Human todo', '## Human To-Do']) {
    const root = repo({ [STORY]: ['# Story 01-02 — La chose', '', heading, '', '- [ ] (before: deploy) Lost'] });
    writeChecklist(root);
    assert.match(checkChecklist(root) ?? '', /Headings to write « ## Human to-do » \(1\):\n.*story\.md:3: /, heading);
  }
  const quoted = repo({ [STORY]: ['# Story', '', 'Under `## Human to-dos`.', '```', '## Human to-dos', '```', '## Human prerequisites'] });
  writeChecklist(quoted);
  assert.equal(checkChecklist(quoted), null);
});

test('case and spacing do not misfile a deadline', () => {
  const root = repo({ [STORY]: story('- [ ] (Before: deploy) Capital', '- [ ]  (before:  deploy) Spaces', '- [ ] ( before:deploy ) Tight') });
  writeChecklist(root);
  const text = checklist(root);
  assert.doesNotMatch(text, /### Autres échéances|### Sans échéance/);
  assert.equal(checkChecklist(root), null);
});

test('a deadline tag that is not understood is named by file and line', () => {
  const root = repo({ [STORY]: story('- [ ] (before: deploy, prod) A', '- [ ] (before deploy) B', '- [ ] (befor: deploy) C', '- [ ] (before: close) D', '- [ ] (decision) E', '- [ ] (once the accounts exist) F') });
  writeChecklist(root);
  const problem = checkChecklist(root);
  assert.match(problem, /Unknown deadline tags under « ## Human to-do » \(3\):\n.*story\.md:5: .*\n.*story\.md:6: .*\n.*story\.md:7: /);
});

test('masks a number written with 237 and no plus, and a landline, but no date, number of story, hash, price or migration', () => {
  const numbers = ['237 6 99 00 11 22', '237699001122', '237 222 22 33 44', '222 22 33 44', '233-42-11-00', '242000000'];
  const kept = 'the 30/12/2026, 2026-12-30, 22-12-2026, story 13-06, commit dae3ed44 or 2334567, 3 000 F, 2 500 000 F, `20261206110000_no_reference_moderation`, 237 tests';
  const root = repo({ [STORY]: story(`- [ ] (later) Call ${numbers.join(', ')}; keep ${kept}.`) });
  writeChecklist(root);
  assert.ok(checklist(root).includes(`Call ${numbers.map(() => '(numéro masqué)').join(', ')}; keep ${kept}.`), checklist(root));
});

test('a checklist with CRLF line endings that says the right thing passes the check', () => {
  const root = repo({ [STORY]: story('- [ ] (before: deploy) Buy the domain', '- [ ] (later) Next') });
  writeChecklist(root);
  writeFileSync(join(root, 'docs/launch-checklist.md'), checklist(root).replace(/\n/g, '\r\n'));
  assert.equal(checkChecklist(root), null);
});
