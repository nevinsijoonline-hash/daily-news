# Nevin's Daily Tech & Frontier Briefing

A static news portal at **https://dailynews.nevinprojects.fun**. A GitHub Actions job refreshes `data/news.json` every day at 08:00 UTC, and Cloudflare Pages redeploys on every push to `main`.

No build step is needed. The site is plain HTML, CSS, and vanilla JS.

## Project layout

```
index.html                  UI and SEO/Open Graph tags
styles.css                  Light/dark theme, pills, search, responsive grid
app.js                      Loads data/news.json, renders filters, search, cards
data/news.json              Story data (seeded with 25 placeholder stories)
scripts/fetch_news.py       RSS fetch, dedupe, categorize/summarize, validate, write
requirements.txt            Python deps (none required)
.github/workflows/daily-update.yml   Daily cron + manual runs
```

## 1. Push the code to GitHub

```bash
cd daily-news
git init -b main
git add .
git commit -m "Initial commit: daily news portal"
git remote add origin https://github.com/<your-username>/daily-news.git
git push -u origin main
```

## 2. Add API secrets (optional but recommended)

The updater works without any keys by using RSS feeds and keyword categorization. For higher-quality summaries and categories, add one key:

1. On GitHub, open the repo, then **Settings → Secrets and variables → Actions**.
2. Under **Secrets**, click **New repository secret** and add `GEMINI_API_KEY` (or `OPENAI_API_KEY`).
3. Optional: under **Variables**, add `GEMINI_MODEL` (default `gemini-2.5-flash`) to pick a different model.

If both keys are present, Gemini is used.

## 3. Test the workflow

1. Go to the **Actions** tab, select **Daily news update**, and click **Run workflow**.
2. Wait for it to finish. If the run succeeds, it commits a new `data/news.json` to `main`.
3. If it fails, the existing `data/news.json` is left untouched. Check the logs for the reason (usually a feed that changed URL or a missing API key).

Feed URLs live in the `FEEDS` list in `scripts/fetch_news.py`. Check them occasionally, since publishers sometimes move them.

## 4. Connect Cloudflare Pages

1. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git**.
2. Authorize GitHub and select the `daily-news` repository.
3. Use these build settings:
   - **Production branch:** `main`
   - **Framework preset:** None
   - **Build command:** *(leave empty)*
   - **Build output directory:** `/` (or `.`)
4. Click **Save and Deploy**. The first deploy should finish in under a minute.

Every push to `main`, including the daily bot commit, triggers a new deployment automatically.

## 5. Bind the custom domain

1. In the Pages project, open **Custom domains → Set up a custom domain**.
2. Enter `dailynews.nevinprojects.fun`.
3. If `nevinprojects.fun` already uses Cloudflare DNS, Cloudflare creates the CNAME record for you. Otherwise, create a CNAME record at your DNS provider: name `dailynews`, target `<your-project>.pages.dev`.
4. Wait for the certificate to become active (usually a few minutes), then visit https://dailynews.nevinprojects.fun.

## Local preview

`fetch()` needs an HTTP server, so don't open `index.html` directly from disk:

```bash
python -m http.server 8000
# then visit http://localhost:8000
```

## Updater behavior

- Pulls the last 72 hours from each feed, skipping any feed that fails.
- Deduplicates by URL and normalized title.
- Targets 20 to 40 stories, capped at 40, and spreads them across categories.
- Validates the schema before writing. If validation fails or too few stories are found, the existing file is kept and the job exits with an error.
- Writes atomically (temp file, then rename), so the site never reads a half-written file.

## Notes

- The 25 seeded stories in `data/news.json` are illustrative placeholders. Their source links point to publication homepages. The first successful workflow run replaces them.
- Summaries from the keyword fallback are excerpts from feed descriptions, not rewritten text. Add an API key for proper summaries.
