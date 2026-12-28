// The tools the visitor's AI calls from this page. They only read public GitHub data. The search tool uses the same
// ranking as the list on the page, so the chat and the list agree.

import { claimsOf, filePaths, openIssues, parseRepo, readFile, readIssue } from './github.js';
import { parseSkills, rankIssues } from './rank.js';

const FILE_CHARS = 9000;
const NOISE = /(^|\/)(node_modules|dist|build|vendor)\/|\.(png|jpe?g|gif|svg|ico|woff2?|lock|map)$|package-lock\.json$/i;
const repoField = { type: 'string', description: 'owner/name. Leave it out for the repository chosen on the page.' };

function tool(name, description, properties, required = []) {
  return {
    name,
    description,
    inputSchema: { type: 'object', properties, required },
    annotations: { readOnlyHint: true },
  };
}

export const TOOLS = [
  tool('find_issues', 'Rank open, unassigned issues of a repository against skills, with reasons. Checks the top ones for claims.', {
    repo: repoField,
    skills: { type: 'array', items: { type: 'string' }, description: 'Leave it out for the skills typed on the page.' },
  }),
  tool('read_issue', 'Read one issue in full, its latest comments, and whether somebody already works on it.', {
    repo: repoField,
    number: { type: 'integer', description: 'The issue number' },
  }, ['number']),
  tool('find_files', 'Find file paths in the repository that contain any of the words. Use words from the issue.', {
    repo: repoField,
    words: { type: 'array', items: { type: 'string' }, description: 'Parts of file or folder names, such as "launcher"' },
  }, ['words']),
  tool('read_file', 'Read a file of the repository, such as CONTRIBUTING.md or a source file find_files returned.', {
    repo: repoField,
    path: { type: 'string' },
    start: { type: 'integer', description: 'First line to read. Default 1.' },
  }, ['path']),
];

export function matchPaths(paths, words) {
  const wanted = words.map((word) => String(word).toLowerCase()).filter((word) => word.length > 1);
  return paths
    .filter((path) => !NOISE.test(path))
    .map((path) => ({ path, hits: wanted.filter((word) => path.toLowerCase().includes(word)).length }))
    .filter(({ hits }) => hits > 0)
    .sort((a, b) => b.hits - a.hits || a.path.length - b.path.length)
    .slice(0, 30)
    .map(({ path }) => path);
}

// `chosen` gives the repository and skills typed on the page.
export function createTools(chosen) {
  const run = {
    async find_issues(repo, args) {
      const skills = parseSkills(args.skills?.length ? args.skills : chosen().skills);
      const { total, issues } = await openIssues(repo);
      const top = rankIssues(issues, skills).slice(0, 6);
      const checked = await Promise.all(top.map(async (issue) => ({
        number: issue.number,
        title: issue.title,
        url: issue.url,
        labels: issue.labels,
        why: issue.reasons,
        summary: issue.body.slice(0, 300),
        availability: await claimsOf(repo, issue.number).catch(() => ({ status: 'unsure', note: 'Could not check' })),
      })));
      return { repo, skills, unassignedOpenIssues: total, looked_at: issues.length, best: checked };
    },
    async read_issue(repo, args) {
      const issue = await readIssue(repo, Number(args.number));
      return { ...issue, body: issue.body.slice(0, 6000) };
    },
    async find_files(repo, args) {
      return { repo, paths: matchPaths(await filePaths(repo), args.words ?? []) };
    },
    async read_file(repo, args) {
      const start = Math.max(1, Number(args.start) || 1);
      const text = (await readFile(repo, args.path)).split('\n').slice(start - 1).join('\n');
      return { path: args.path, start, cut: text.length > FILE_CHARS, text: text.slice(0, FILE_CHARS) };
    },
  };
  return {
    async listTools() {
      return TOOLS;
    },
    async callTool(name, args = {}) {
      if (!Object.hasOwn(run, name)) {
        throw new Error(`Unknown tool ${name}`);
      }
      return JSON.stringify(await run[name](parseRepo(args.repo || chosen().repo), args));
    },
  };
}
