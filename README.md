# GitHub Wrapped

Look up a public GitHub profile and choose a year. Overview and Activity show the contribution heatmap, daily and monthly drilldowns, and your best seven-day stretch. Activity also exports the calendar as CSV. Projects ranks owned public repos and languages, shows current stars and forks, and includes a public repository inspector. Collaboration covers public pull requests, issues, reviews, and outside projects. Compare supports two profiles or two years, using a common date range when one year is in progress.

Story plays six animated chapters with a coding archetype and milestones. Share creates four PNG layouts, a nine-second story video in compatible browsers, and a Markdown recap link. Direct links reopen the selected screen, and recent recaps are available on the home page.

## Run locally

Serve this folder with any static HTTP server. For example, run `python -m http.server 8000`, then open `http://localhost:8000`.

The site uses plain HTML, CSS, and JavaScript. The [GitHub Contributions API](https://github.com/grubersjoe/github-contributions-api) supplies the calendar shown on each public profile, including anonymous private activity counts when the profile owner chooses to share them. Successful calendars are cached in the browser for an hour. The example card uses sample data.

Projects and Collaboration load on demand from [GitHub REST search](https://docs.github.com/en/rest/search/search). Owned-repo commit rankings and commit hours use the newest 100 matches with duplicates removed. Language rankings use the current primary language of each repo in that sample. Collaboration can count reviews on public PRs opened in a given year. The dates of individual reviews are outside that measure. Stars, forks, and followers are current snapshots. GitHub can rate-limit requests or return partial search results.

Feature research included [GitShine](https://gitshine.com/wrapped), [10015 Tools](https://10015.io/tools/github-wrapped), [GitHub Unwrapped](https://githubunwrapped.com/about), and [Deep Dot Space GitHub Wrapped](https://github.com/deepdotspace/githubwrapped).
