# Builder brief v5: specdoc, after trial 2 (gymlog)

Paul, 7 Dec 2026, after the gymlog trial: "Yeah do v5". Evidence for every item: `TRIAL-gymlog.md` (frictions 1-20). The tool goes to its own
public repo after this, so v5 is about being cheap to live with on a big, fast-moving codebase. Earlier briefs still hold unless changed here.

## Hard rules
One file, Node 22+ built-ins only; nothing project-specific; Windows paths work. Edit only `tools/specdoc/` (specdoc.mjs, its tests, README).
Do not commit, install anything or run the repo's suites. Tests: `node --test "tools/specdoc/*.test.mjs"`. Every existing test keeps passing
unless this brief changes the behaviour it pins (say which). Every v4 page keeps working: **adopted projects must not see a wall of new
warnings after upgrading** (see 4). Aim to stay under ~1,500 lines for the tool; README under ~300.

## 1. Claim part of a file (frictions 18, the big one)
- `code:` (and `links:` file entries, and fact paths) accept `path#anchor`:
  - `#name` for code: the extent of the first top-level-ish declaration of `name`: `function name`, `async function name`, `class name`,
    `const|let|var name`, `export (default )?(async )?function|class|const name`, `type name`, `interface name`, `enum name`, `def name`
    (Python: extent = until the next line with indentation <= the def's), and an object/class member `name(`/`name:`/`name =` when no
    top-level match exists. Extent for brace languages: from the declaration line to where the brace/paren/bracket depth that opened after it
    returns to its starting level (skip braces inside strings, template literals and comments as far as a small scanner can; document the limits).
    A declaration with no opening brace before its `;` or end of line (e.g. `const X = 3;`) is that one statement.
  - `#dotted.path` for `.json`: the subtree (as facts already address it).
  - `#Heading text` for `.md`: the section from that heading to the next heading of the same or higher level (match case-insensitively).
  - `#L10-L40`: a line range (documented as fragile; for files with no symbols).
- The stamp of `path#anchor` hashes only that extent (normalised like file stamps). A missing anchor is an ERROR on built/on-preview/live
  pages (`anchor not found: path#name`), a WARN on planned pages, and never fails `stamp` for other entries (see 5).
- Coverage: a file counts as claimed when any non-retired page claims it whole OR any anchor in it. Add a third section to `coverage`:
  files claimed only through anchors, with the claimed anchors (informational).
- Facts can be scoped: `path#name: has "x"` / `lacks` / `NAME = v` search only inside the extent.

## 2. Show why a page is stale (friction 18)
- `specdoc stale [--since <ref>] [--diff] [--json]`: lists pages with "changed since stamped" entries, grouped by page, each with the changed
  entries. With `--since <ref>` (git ref or date, as for pack) and `--diff`: under each changed code entry print `git diff <ref> -- <file>`
  hunks, and for an anchor only hunks overlapping the anchor's CURRENT line range. Without git, `--diff` is a usage error.
- `check`'s "changed since stamped" lines stay as they are, plus one summary line at the end: `N pages changed since stamped (specdoc stale)`.

## 3. More fact forms (frictions 5, 6, 7, 8, 9, 10, 20)
- `path: absent` / `path: present`: the file or directory does not / does exist. (On retired pages: `present` holding warns as usual.)
- Folder facts: a path ending in `/` (or naming a directory) searches every file under it (skip dot-dirs, node_modules, binary files over
  1 MB): `dir/: has "x"` holds if any file has it; `lacks` if none does. The failure message names the first file and line found.
- Code-only text: `path: code-has "x"` / `code-lacks "x"`: like has/lacks but lines that are entirely comments are removed first (`//`, `#`
  for .py/.sh/.yml/.yaml/.toml, `/* ... */` blocks, lines starting with `*` inside a block comment, `<!-- -->`), and trailing `//` comments.
- `path: NAME absent`: no assignment of NAME exists (the assignment rules of `NAME = v`). Message on failure gives the line.
- JSON: `NAME.length = n` on an array (items) or object (keys); select `arr[key=value].field` (first element whose `key` equals value, string
  compare after JSON parse of value when it parses); `path: some.json.path absent` for a JSON path that must not exist.
- Escapes inside `"..."`: `\"` and `\\` are unescaped. Document it.
- Fix the assignment parser for typed constants whose type has nested generics or quotes (`X: Record<Exclude<T,'off'>, number> = {...}`):
  the value starts after the first `=` that is at generic depth 0 and outside quotes.

## 4. Link stamps hash the essentials (friction 2) — without breaking adopted projects
- A link (page to page) stamp now hashes only the linked page's `title`, `status`, `summary` and `superseded_by` (normalised). Body edits,
  link lists and the linked page's own stamps no longer cascade.
- Compatibility: when checking a link stamp, accept it if it equals EITHER the new essentials hash or the v4 whole-page hash of the linked
  page's current content. `stamp` always writes the new form. So upgrading changes nothing visible; pages migrate as they are re-stamped.
  Add `specdoc stamp --upgrade` that rewrites only link stamps that are currently fresh under the v4 rule to the new form (no re-read needed:
  nothing changed), and reports how many.
- File and anchor stamps are unchanged in meaning.

## 5. Stamp and check ergonomics (frictions 3, 4, 13, 14, 15)
- `stamp <id>` stamps every entry that resolves and leaves unresolved ones as they are, with a WARN per unresolved entry; exit 0 unless
  nothing could be stamped and something was unresolved (exit 1).
- `check` reports every unresolved link on a page (not only the first) and still evaluates that page's facts.
- `stamp --quiet` (and `--all --quiet`): only the summary line.
- Header values: strip one pair of matching surrounding quotes from scalar values (title, summary, status...).
- The "live page links to planned/dropped page" WARN ends with `(use about: for a reference)`.
- `check --planned`: also evaluates facts on planned pages, reported as `INFO planned fact fails: ...` (never errors or warnings).

## 6. init (frictions 1, 16, 19)
- `init` writes (or appends to) `.gitattributes` at the project root: `<tool dir>/*.mjs text eol=lf` (tool dir relative to the project root,
  from where the running specdoc.mjs lives), unless an equivalent line is already there. Prints what it did.
- `init --rules <file>`: if `<file>` does not exist at the project root but a file with that basename exists in a subfolder (excluding
  node_modules/dot-dirs), refuse with a usage error naming the candidates (`did you mean gymlog/CLAUDE.md?`); `--force` creates it anyway.
- The rules text names the command once: first line `Tool: \`<tool>\` (below: \`specdoc\`).`, then rules write `specdoc check`, `specdoc stamp
  <id>` etc. Add one rule-text clause to rule 3: claim the part of a big shared file a page describes (`path#symbol`), not the whole file.
  The block text changes, so adopted projects get the existing "rules block out of date" WARN until they re-run `init --rules`: that is the
  intended upgrade path; say so in the README.

## 7. Duplicates (friction 17), small
- WARN `possible duplicate of <id>` when two pages of the same status class (both active or both retired) have the same normalised title,
  or claim the identical `code:` set (2+ entries). Cheap; no fuzzy matching.

## Also
- README: update for every item; a short "Upgrading from v4" section (nothing breaks; `stamp --upgrade`; `init --rules` refresh; move big-file
  claims to anchors when stale noise bites). Keep the tone and size.
- Tests for every item, including: anchor extents for a TS function, a const one-liner, a class method, a Python def, a JSON subtree, a
  Markdown section, a line range; anchor stamp unaffected by an edit elsewhere in the file and changed by an edit inside; scoped facts;
  `stale --since --diff` with a temp git repo (skip without git) showing only hunks inside the anchor; absent/present; folder facts;
  code-has ignoring a comment; NAME absent; JSON length/select/absent; escapes; the generic-type parser; v4 link stamps still accepted and
  `--upgrade` rewriting them; a body edit to a linked page no longer making the linker stale; partial stamp with an unresolved link;
  all unresolved links reported; quoted title stripped; about: hint; check --planned INFO; init .gitattributes and the --rules refusal;
  duplicate warning.
- Report: line counts, test summary pasted, a smoke run on a temp project exercising anchors + stale --diff + the new facts, and every
  deviation with its reason.
