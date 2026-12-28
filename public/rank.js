// Scores issues against a person's skills. Pure functions, no network, so the ranking is testable and
// every score comes with the reasons behind it.

const ALIASES = {
  javascript: ['javascript', 'js', 'node', 'nodejs'],
  typescript: ['typescript', 'ts', 'tsx'],
  python: ['python', 'py', 'django', 'flask', 'fastapi'],
  react: ['react', 'jsx', 'tsx'],
  css: ['css', 'stylesheet', 'layout', 'styling'],
  docs: ['docs', 'documentation', 'readme'],
  writing: ['docs', 'documentation', 'readme', 'typo'],
  accessibility: ['accessibility', 'a11y', 'aria', 'screen reader'],
  testing: ['test', 'tests', 'testing', 'playwright', 'jest'],
  ai: ['ai', 'llm', 'model', 'prompt', 'mcp', 'rag'],
  go: ['golang', 'go.mod'],
};

const STARTER = /good[ -]first|beginner|starter|easy|first[ -]timers/i;
const WELCOME = /help[ -]wanted|accepted|contributions?[ -]welcome/i;
const FEATURE = /enhancement|feature|proposal/i;
const NOT_READY = /blocked|needs[ -]|wontfix|won't fix|duplicate|invalid|question|discussion|stale|on hold/i;

export function parseSkills(text) {
  const list = Array.isArray(text) ? text : String(text ?? '').split(',');
  return [...new Set(list.map((item) => String(item).trim().toLowerCase()).filter(Boolean))].slice(0, 12);
}

// Matches whole words only: "c++" is not "c", and "java" is not "javascript".
function mentions(text, term) {
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\w+#])${escaped}(?![\\w+#])`, 'i').test(text);
}

export function scoreIssue(issue, skills) {
  const reasons = [];
  const matched = [];
  const labels = issue.labels.join(' | ');
  let score = 0;

  for (const skill of skills) {
    const terms = ALIASES[skill] ?? [skill];
    const inTitle = terms.some((term) => mentions(issue.title, term));
    const inLabels = terms.some((term) => mentions(labels, term));
    const inBody = terms.some((term) => mentions(issue.body, term));
    if (inTitle || inLabels || inBody) {
      matched.push(skill);
      score += (inTitle ? 5 : 0) + (inLabels ? 4 : 0) + (inBody ? 2 : 0);
    }
  }
  if (matched.length) {
    reasons.push(`Matches ${matched.join(', ')}`);
  }
  if (STARTER.test(labels)) {
    score += 4;
    reasons.push('Labelled for newcomers');
  }
  if (WELCOME.test(labels)) {
    score += 3;
    reasons.push('Maintainers want help on it');
  }
  if (FEATURE.test(labels) && !WELCOME.test(labels) && !STARTER.test(labels)) {
    score -= 3;
    reasons.push('Feature idea: ask if maintainers want it first');
  }
  if (NOT_READY.test(labels)) {
    score -= 6;
    reasons.push('A label says it may not be ready');
  }
  if (issue.body.trim().length < 120) {
    score -= 2;
    reasons.push('Short description');
  }
  if (issue.comments > 10) {
    score -= 1;
    reasons.push('Long discussion to read first');
  }
  return { ...issue, score, matched, reasons };
}

export function rankIssues(issues, skills) {
  return issues
    .map((issue) => scoreIssue(issue, skills))
    .sort((a, b) => b.score - a.score || b.createdAt.localeCompare(a.createdAt));
}
