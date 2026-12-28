// Reads public data from GitHub in the visitor's own browser. No token: GitHub allows each visitor 10 searches a
// minute and 60 other reads an hour, so every answer is kept for ten minutes.

import { readClaims } from './claims.js';

const API = 'https://api.github.com';
const KEEP_MS = 10 * 60_000;
const SEARCH_PAGES = 2;
const cache = new Map();

export function parseRepo(input) {
  const text = String(input ?? '').trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/[?#].*$/, '');
  const [owner, name] = text.split('/');
  const repo = (name ?? '').replace(/\.git$/, '');
  if (!/^[\w-]+$/.test(owner ?? '') || !/^[\w.-]+$/.test(repo) || /^\.+$/.test(repo)) {
    throw new Error('Write the repository as owner/name, such as tensorpass/aiconnect.');
  }
  return `${owner}/${repo}`;
}

function failure(response) {
  if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
    const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
    const minutes = Math.max(1, Math.ceil((reset - Date.now()) / 60_000));
    return new Error(`GitHub's limit for visitors without an account is used up. Try again in ${minutes || 1} min.`);
  }
  if (response.status === 404 || response.status === 422) {
    return new Error('GitHub has no public repository, issue or file at that name.');
  }
  return new Error(`GitHub answered with error ${response.status}. Try again in a moment.`);
}

function cached(url, read) {
  const kept = cache.get(url);
  if (kept && Date.now() - kept.at < KEEP_MS) {
    return kept.value;
  }
  const value = fetch(url).then((response) => {
    if (!response.ok) {
      throw failure(response);
    }
    return read(response);
  });
  cache.set(url, { at: Date.now(), value });
  value.catch(() => cache.delete(url));
  return value;
}

const json = (path) => cached(`${API}${path}`, (response) => response.json());

export function toIssue(raw) {
  return {
    number: raw.number,
    title: raw.title,
    url: raw.html_url,
    body: raw.body ?? '',
    labels: raw.labels.map((label) => label.name),
    comments: raw.comments,
    author: raw.user?.login ?? 'unknown',
    createdAt: raw.created_at,
  };
}

// The newest open issues with no assignee and no linked pull request.
export async function openIssues(repo) {
  const query = encodeURIComponent(`repo:${repo} is:issue is:open no:assignee -linked:pr`);
  const issues = [];
  let total = 0;
  for (let page = 1; page <= SEARCH_PAGES; page += 1) {
    const found = await json(`/search/issues?q=${query}&sort=created&order=desc&per_page=100&page=${page}`);
    total = found.total_count;
    issues.push(...found.items.map(toIssue));
    if (issues.length >= total) {
      break;
    }
  }
  return { total, issues };
}

const timeline = (repo, number) => json(`/repos/${repo}/issues/${number}/timeline?per_page=100`);

export const claimsOf = async (repo, number) => readClaims(await timeline(repo, number), repo);

export async function readIssue(repo, number) {
  const [raw, events] = await Promise.all([json(`/repos/${repo}/issues/${number}`), timeline(repo, number)]);
  return {
    ...toIssue(raw),
    state: raw.state,
    assignees: raw.assignees.map((person) => person.login),
    availability: readClaims(events, repo),
    latestComments: events.filter((event) => event.event === 'commented').slice(-6)
      .map((event) => ({ author: event.user?.login, body: (event.body ?? '').slice(0, 700) })),
  };
}

export async function filePaths(repo) {
  const { tree } = await json(`/repos/${repo}/git/trees/HEAD?recursive=1`);
  return tree.filter((entry) => entry.type === 'blob').map((entry) => entry.path);
}

export function readFile(repo, path) {
  const safe = String(path).split('/').filter((part) => part && part !== '.' && part !== '..').map(encodeURIComponent);
  return cached(`https://raw.githubusercontent.com/${repo}/HEAD/${safe.join('/')}`, (response) => response.text());
}
