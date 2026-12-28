import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSkills, rankIssues, scoreIssue } from '../public/rank.js';
import { readClaims } from '../public/claims.js';
import { pickIssues } from '../public/pick.js';
import { parseRepo } from '../public/github.js';
import { createTools, matchPaths, TOOLS } from '../public/tools.js';

const NOW = Date.parse('2026-12-28T12:00:00Z');
const issue = (over) => ({
  number: 1, title: '', body: 'x'.repeat(200), labels: [], comments: 0, createdAt: '2026-12-01T00:00:00Z', ...over,
});
const comment = (login, body, at = '2026-12-27T12:00:00Z', type = 'User') => (
  { event: 'commented', user: { login, type }, body, created_at: at }
);

test('skills are trimmed, lower case and unique', () => {
  assert.deepEqual(parseSkills(' React, react ,CSS,'), ['react', 'css']);
});

test('a skill matches whole words only', () => {
  assert.deepEqual(scoreIssue(issue({ title: 'JavaScript crash' }), ['java']).matched, []);
  assert.deepEqual(scoreIssue(issue({ title: 'C++ build' }), ['c']).matched, []);
  assert.deepEqual(scoreIssue(issue({ title: 'C++ build' }), ['c++']).matched, ['c++']);
});

test('a matching starter issue ranks above a blocked one', () => {
  const ranked = rankIssues([
    issue({ number: 1, title: 'React bug', labels: ['blocked'] }),
    issue({ number: 2, title: 'React bug', labels: ['good first issue'] }),
  ], ['react']);
  assert.deepEqual(ranked.map((item) => item.number), [2, 1]);
});

test('a feature idea ranks below a bug until maintainers accept it', () => {
  const score = (...labels) => scoreIssue(issue({ labels }), []).score;
  assert.ok(score('enhancement') < score('bug'));
  assert.ok(score('enhancement', 'accepted') > score('bug'));
});

test('a recent claim in a comment makes an issue taken', () => {
  for (const words of ['/claim', "I'd like to work on this", 'I’ll take this one', 'Can I work on it?', 'please assign this to me']) {
    assert.equal(readClaims([comment('ana', words)], 'a/b', NOW).status, 'taken', words);
  }
});

test('released, old, quoted and bot claims leave an issue free', () => {
  const free = [
    [comment('ana', '/claim'), comment('ana', '/unclaim')],
    [comment('ana', '/claim', '2026-10-01T00:00:00Z')],
    [comment('ana', '> can I work on this?\nStill happens for me.')],
    [comment('helper', '/claim to take this issue', undefined, 'Bot')],
  ];
  for (const events of free) {
    assert.equal(readClaims(events, 'a/b', NOW).status, 'free');
  }
});

test('an open pull request takes an issue and a closed one does not', () => {
  const reference = (state, url = 'https://github.com/a/b/pull/9') => [{
    event: 'cross-referenced', source: { issue: { number: 9, html_url: url, state, pull_request: {} } },
  }];
  assert.equal(readClaims(reference('open'), 'a/b', NOW).status, 'taken');
  assert.equal(readClaims(reference('closed'), 'a/b', NOW).status, 'free');
  assert.equal(readClaims(reference('open', 'https://github.com/c/d/pull/9'), 'a/b', NOW).status, 'free');
});

test('a repository is read from a name or an address', () => {
  assert.equal(parseRepo('tensorpass/aiconnect'), 'tensorpass/aiconnect');
  assert.equal(parseRepo('https://github.com/tensorpass/aiconnect.git'), 'tensorpass/aiconnect');
  assert.equal(parseRepo('https://github.com/tensorpass/aiconnect/issues?q=1'), 'tensorpass/aiconnect');
  for (const bad of ['', 'aiconnect', 'a b/c', 'a/..', 'a/b c']) {
    assert.throws(() => parseRepo(bad), /owner\/name/, bad);
  }
});

test('paths rank by how many words they hold and skip built files', () => {
  assert.deepEqual(
    matchPaths(['dist/chat.js', 'src/chat/launcher.ts', 'src/chat.ts', 'README.md'], ['chat', 'launcher']),
    ['src/chat/launcher.ts', 'src/chat.ts'],
  );
});

test('every tool is read only and an unknown one is refused', async () => {
  assert.ok(TOOLS.every((item) => item.annotations.readOnlyHint));
  const tools = createTools(() => ({ repo: 'a/b', skills: [] }));
  await assert.rejects(tools.callTool('constructor'), /Unknown tool/);
});

const numbered = (count) => Array.from({ length: count }, (_, index) => issue({ number: index + 1 }));

test('the search goes past taken issues to find free ones and shows those first', async () => {
  const check = async (number) => ({ status: number <= 10 ? 'taken' : 'free' });
  const { picked, checks, free } = await pickIssues(numbered(50), check);
  assert.equal(checks, 16);
  assert.equal(free, 6);
  assert.equal(picked[0].issue.number, 11);
  assert.equal(picked.length, 8);
});

test('the search stops at its budget, and after a batch where every check fails', async () => {
  assert.equal((await pickIssues(numbered(50), async () => ({ status: 'taken' }))).checks, 24);
  const failed = await pickIssues(numbered(50), async () => { throw new Error('limit'); });
  assert.equal(failed.checks, 8);
  assert.equal(failed.picked[0].availability.status, 'unsure');
});
