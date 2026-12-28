// Picks the issues to show from a ranked list. Popular repositories have a pull request on most good issues, so it
// keeps checking further down the list until enough are free or the budget of GitHub reads for one search is spent.

const BATCH = 8;
const MAX_CHECKS = 24;
const WANTED_FREE = 5;
const ORDER = { free: 0, unsure: 1, taken: 2 };
const UNCHECKED = { status: 'unsure', note: 'Could not check for claims, look at the comments yourself' };

// `check` gives the availability of an issue number. One that fails leaves its issue unsure.
export async function pickIssues(ranked, check, shown = BATCH) {
  const checked = [];
  const free = () => checked.filter(({ availability }) => availability.status === 'free').length;
  while (checked.length < Math.min(ranked.length, MAX_CHECKS) && free() < WANTED_FREE) {
    const batch = ranked.slice(checked.length, checked.length + BATCH);
    checked.push(...await Promise.all(batch.map(async (issue) => (
      { issue, availability: await check(issue.number).catch(() => UNCHECKED) }
    ))));
    // GitHub's limit is used up, so more checks would fail too.
    if (checked.slice(-batch.length).every(({ availability }) => availability === UNCHECKED)) {
      break;
    }
  }
  const picked = checked
    .sort((a, b) => ORDER[a.availability.status] - ORDER[b.availability.status])
    .slice(0, shown);
  return { picked, checks: checked.length, free: free() };
}
