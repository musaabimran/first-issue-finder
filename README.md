# First Issue Finder

Enter your skills and a GitHub repository. You get open issues that suit you and that nobody seems to be working on, and an AI chat that explains where to start.

An empty assignee field does not mean an issue is free. People claim issues in comments or simply open a pull request, so this checks the issue's timeline for both.

The chat runs on [AI Connect](https://github.com/tensorpass/aiconnect), so it answers on each visitor's own AI account and this site holds no API key.

## How it works

1. **Search.** The browser asks GitHub for the newest open issues (200 at most) with no assignee and no linked pull request.
2. **Rank.** `rank.js` scores each one by your skills, its labels and its description, and shows the reasons. No AI is involved, so the list works for everyone.
3. **Check.** `claims.js` reads the timeline of the best matches, going further down the list until five look free or 24 are checked, for recent claims such as `/claim` or "I'd like to work on this", and for open pull requests that mention the issue.
4. **Explain.** The chat has four read only tools: `find_issues`, `read_issue`, `find_files` and `read_file`. The model reads the issue, the project's rules and the code before it names the files to open first.

There is no server. The tools run in the page through the `tools` property of `<aiconnect-chat>`.

## Run it

```bash
npm start   # http://localhost:8788, needs Python 3
npm test    # needs Node.js 22 or later
```

There is nothing to install and no build step.

## Deploy to Cloudflare Pages

Connect the repository, leave the build command empty and set the output directory to `public`. `public/_headers` sets the Content Security Policy.

For AI Connect's free answers, create a site key for your domain and put it in `data-site-key` in `public/index.html`:

```bash
npx @tensorpass/aiconnect site-key your-project.pages.dev
```

## Limits

- GitHub allows a visitor without a token 10 searches a minute and 60 other reads an hour. One search uses about 10 to 26 of them, and answers are kept for 10 minutes.
- Claims are found by matching common English phrases, so an unusual one can be missed. Read the comments before you start.
- Only the first 100 events of an issue are read. Longer threads are marked as unsure, unless a claim was found.
- Public repositories only.

## Licence

MIT
