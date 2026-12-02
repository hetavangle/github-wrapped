# GitHub Wrapped

Look up a public GitHub profile and choose a year. Overview shows the contribution heatmap and highlights. Activity lets you inspect individual months and days or download a daily CSV. Compare puts two years side by side and uses the same date range when one is still in progress. A recap link opens the selected screen, and recent recaps are available from the home page.

## Run locally

Serve this folder with any static HTTP server. For example, run `python -m http.server 8000`, then open `http://localhost:8000`.

The site uses plain HTML, CSS, and JavaScript. The [GitHub Contributions API](https://github.com/grubersjoe/github-contributions-api) supplies the calendar shown on each public profile, including anonymous private activity counts when the profile owner chooses to share them. Successful calendars are cached in the browser for an hour. The example card uses sample data.
