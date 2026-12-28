// The page: runs the search, draws the list, and hands the chat its tools and a question for the best match.

import { claimsOf, openIssues, parseRepo } from './github.js';
import { parseSkills, rankIssues } from './rank.js';
import { createTools } from './tools.js';

const SHOWN = 8;
const form = document.querySelector('#search');
const { skills: skillsField, repo: repoField } = form.elements;
const button = form.querySelector('button');
const status = document.querySelector('#status');
const results = document.querySelector('#results');
const chat = document.querySelector('aiconnect-chat');
let run = 0;

chat.tools = createTools(() => ({ repo: repoField.value, skills: skillsField.value }));

function say(text, isError = false) {
  status.textContent = text;
  status.classList.toggle('error', isError);
}

function line(text, className = '') {
  const element = document.createElement('p');
  element.textContent = text;
  element.className = className;
  return element;
}

// Issue titles are other people's words, so they only ever go in as text.
function drawIssue(issue, availability) {
  const item = document.createElement('li');
  const title = document.createElement('h3');
  const link = document.createElement('a');
  const number = document.createElement('span');
  link.href = issue.url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = issue.title;
  number.className = 'number';
  number.textContent = ` #${issue.number}`;
  title.append(link, number);
  item.append(title, line(availability.note, `claim ${availability.status}`));
  if (issue.reasons.length) {
    item.append(line(issue.reasons.join('. ')));
  }
  return item;
}

async function search() {
  run += 1;
  const mine = run;
  button.disabled = true;
  results.replaceChildren();
  try {
    const repo = parseRepo(repoField.value);
    const skills = parseSkills(skillsField.value);
    history.replaceState(null, '', `?${new URLSearchParams({ repo, skills: skills.join(',') })}`);
    say(`Reading the open issues of ${repo}…`);
    const { total, issues } = await openIssues(repo);
    if (!issues.length) {
      say(`${repo} has no open issue without an assignee or a linked pull request.`);
      return;
    }
    const ranked = rankIssues(issues, skills);
    const top = ranked.slice(0, SHOWN);
    say('Checking who is already working on the best matches…');
    const checks = await Promise.all(top.map((issue) => claimsOf(repo, issue.number)
      .catch(() => ({ status: 'unsure', note: 'Could not check for claims, look at the comments yourself' }))));
    if (mine !== run) {
      return;
    }
    const order = { free: 0, unsure: 1, taken: 2 };
    const pairs = top.map((issue, index) => [issue, checks[index]])
      .sort((a, b) => order[a[1].status] - order[b[1].status]);
    results.replaceChildren(...pairs.map(([issue, check]) => drawIssue(issue, check)));

    const read = issues.length < total ? `the newest ${issues.length} of ${total}` : `${total}`;
    const matched = ranked.some((issue) => issue.matched.length);
    say(`Ranked ${read} unassigned issues. ${matched ? 'Best matches first.' : 'None mentions your skills, so these are the easiest to approach.'}`);
    const free = pairs.filter(([, check]) => check.status === 'free').slice(0, 2);
    chat.setAttribute('suggestions', JSON.stringify([
      ...free.map(([issue]) => `Where do I start with #${issue.number}?`),
      'Which issue should I pick, and why?',
    ]));
  } catch (error) {
    if (mine === run) {
      say(error instanceof TypeError ? 'GitHub could not be reached. Check your connection.' : error.message, true);
    }
  } finally {
    if (mine === run) {
      button.disabled = false;
    }
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void search();
});

// A shared link carries the repository and the skills.
const shared = new URLSearchParams(location.search);
repoField.value = shared.get('repo') || repoField.value;
skillsField.value = shared.get('skills') || '';
if (skillsField.value) {
  void search();
}
