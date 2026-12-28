// Decides whether somebody already works on an issue, from its GitHub timeline. An empty assignee field is not
// enough: most people claim an issue in a comment, or just open a pull request.

const CLAIM = new RegExp([
  '^\\s*/(claim|assign)\\b',
  "\\b(i'd|i would) (like|love|be happy) to (work on|take|fix|pick)",
  '\\b(can|could|may) i (work on|take|pick)',
  "\\bi('m| am) (currently )?(working on|taking)",
  "\\bi('ll| will) (work on|take|pick|fix|open a|send a|submit a)",
  '\\b(please )?assign (this |it )?(issue )?to me',
].join('|'), 'im');
const RELEASE = /^\s*\/(unclaim|unassign)\b|\b(no longer|not) (working on|able to work)/im;
const STALE_DAYS = 30;
const PAGE = 100;

// A pull request of another repository, such as a fork or a project that hit the same bug, does not take the issue.
export function readClaims(events, repo, now = Date.now()) {
  const pullsOfRepo = `https://github.com/${repo}/pull/`.toLowerCase();
  const claims = new Map();
  const pulls = new Map();
  for (const event of events) {
    const source = event.source?.issue;
    if (event.event === 'cross-referenced' && source?.pull_request && source.state === 'open'
      && source.html_url.toLowerCase().startsWith(pullsOfRepo)) {
      pulls.set(source.html_url, { number: source.number, url: source.html_url });
    }
    if (event.event !== 'commented' || event.user?.type === 'Bot') {
      continue;
    }
    const login = event.user?.login ?? 'someone';
    // Quoted lines are somebody else's words.
    const body = (event.body ?? '').replace(/^\s*>.*$/gm, '').replace(/’/g, "'");
    if (RELEASE.test(body)) {
      claims.delete(login);
    } else if (CLAIM.test(body)) {
      claims.set(login, Date.parse(event.created_at));
    }
  }
  const fresh = [...claims].filter(([, at]) => now - at < STALE_DAYS * 86_400_000).map(([login]) => login);
  const openPulls = [...pulls.values()];

  if (openPulls.length) {
    return { status: 'taken', note: `Open pull request #${openPulls[0].number} mentions it`, pulls: openPulls };
  }
  if (fresh.length) {
    return { status: 'taken', note: `${fresh[0]} offered to work on it`, pulls: [] };
  }
  if (events.length >= PAGE) {
    return { status: 'unsure', note: 'Long thread, check the latest comments yourself', pulls: [] };
  }
  return { status: 'free', note: 'No claim or open pull request found', pulls: [] };
}
