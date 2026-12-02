# GitHub Wrapped

Look up a public GitHub profile and choose a year to see its contribution calendar, active days, longest streak, and busiest day. A recap link saves the username and year so anyone can open the same view.

## Run locally

Serve this folder with any static HTTP server. For example, run `python -m http.server 8000`, then open `http://localhost:8000`.

The site uses plain HTML, CSS, and JavaScript. The [GitHub Contributions API](https://github.com/grubersjoe/github-contributions-api) supplies the calendar shown on each public profile, including anonymous private activity counts when the profile owner chooses to share them. The example card uses sample data. Live recaps require internet access.
