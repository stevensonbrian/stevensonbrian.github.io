# Editing the website's text

All of the wording on the site (name, headline, About, experience, research,
projects, skills, education, contact) lives in one file:

**[`content/profile.yaml`](content/profile.yaml)**

The portfolio page, the seat-pocket cards and the route map are all built from it.

## Quickest way: edit on github.com

1. Open `content/profile.yaml` in this repository on github.com.
2. Click the pencil icon (**Edit this file**).
3. Make your changes, then click **Commit changes…** → **Commit changes**.
4. Wait about a minute. The **Actions** tab shows the rebuild; when it turns
   green, the live site has your changes (hard-refresh the page if it looks old).

If the file has a mistake, the rebuild stops with a red ✗, **the live site stays
as it was**, and the failed run's log says what to fix, for example:

```
profile.yaml has 1 problem:
  - experience → item 2 → title: is missing
```

## Format cheat sheet

```yaml
experience:
  - title: Logistics Processor        # required
    org: Nordstrom
    where: Scottsdale, AZ             # gives the city code on the route map
    when: May 2026 – Aug 2026         # "Present" marks it as the current stop
    points:                           # bullet points
      - First bullet.
      - Second bullet.
    tags: [KiCad, Python]             # small chips under the entry
    links:
      - label: GitHub repo
        href: https://github.com/...
```

- Indent with **spaces**, never tabs, and keep items lined up.
- Each new entry starts with `- title:`. The page shows entries in file order.
- Text that contains `: ` (colon then space) or starts with a symbol such as
  `[`, `{`, `#`, `&`, `*` or `@` needs quotes: `title: "Note: like this"`.
- Leave out any field that doesn't apply.
- To add a résumé PDF: put it in `public/` (e.g. `public/Brian_Stevenson_Resume.pdf`)
  and set `resume: url: Brian_Stevenson_Resume.pdf`.

## Previewing locally (optional)

```bash
npm install
npm run dev
```

Then open the address it prints. The page reloads as you save `profile.yaml`.
