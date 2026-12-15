# Editing the website's text

Every word on the site lives in one of two files in the `content` folder:

| File | What's in it |
|---|---|
| **[`content/profile.yaml`](content/profile.yaml)** | *Your* content: name, headline, About, interests, experience, research, projects, skills, education, contact. The portfolio page, the seat-pocket cards and the route map are built from it. |
| **[`content/site.yaml`](content/site.yaml)** | Everything else: the browser-tab title, the loading screen ("Boarding"), the top links, the hints and rotating tips, the labels that appear when you point at things, the **?** help panel, the portfolio's section names and headings, the boarding-pass route (PHX → LAX → MNL), the footer, the wording on the passport, boarding pass, notebook and safety card, and the **Privacy & site notes** page (`notes:` at the bottom; keep it true if you ever add analytics or a contact form). |

Change the words after the colon; leave the name before the colon alone (the
site looks things up by that name). In `site.yaml`, `{tap}` becomes "Click" on
a computer and "Tap" on a phone.

The few words painted *into the 3D scene itself* (the text on the passport
cover, the boarding-pass prop, and the pixel lettering on the seatback flight
map) are part of the artwork and aren't in these files.

## Quickest way: edit on github.com

1. Open `content/profile.yaml` (or `content/site.yaml`) in this repository on github.com.
2. Click the pencil icon (**Edit this file**).
3. Make your changes, then click **Commit changes…** → **Commit changes**.
4. Wait about a minute. The **Actions** tab shows the rebuild; when it turns
   green, the live site has your changes (hard-refresh the page if it looks old).

If the file has a mistake, the rebuild stops with a red ✗, **the live site stays
as it was**, and nothing changes until it's fixed. To see what went wrong: open
the **Actions** tab → click the run with the red ✗ → click **build** → the
error is near the bottom, for example:

```
content/profile.yaml line 206 could not be read.
  That line: - group: Project Management:
  Tip: This line has an extra colon. Remove it, or put the whole text after
       the first colon in "double quotes".
```

```
content/site.yaml has 1 problem(s):
  - cabin → resume_lnk: is not a known name (typo?)
```

Fix that line the same way (pencil icon → commit) and it rebuilds.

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

Then open the address it prints. The page reloads as you save either file.
