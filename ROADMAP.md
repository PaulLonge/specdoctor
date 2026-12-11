# Roadmap

An honest list, not a promise. The direction was set in [decision-adoption-first](docs/pages/decision-adoption-first.md): prove the
core loop with other people before adding features.

## Now: adoption

- Publish to npm (`npx specdoctor`) and list the MCP server in the MCP registry.
- First outside users: projects that are not mine, to find where it confuses or breaks.

## Next

- Coverage policies in CI: fail when code that should have a page has none.
- Structural (AST) facts, for claims that text and regex cannot express.
- A bigger trial than the first one (120 blind-graded runs on two projects): more projects, what it costs to write the pages, and
  results per question rather than overall.

## Later

- Multi-repo: pages and boundaries across more than one repository.
- Team ownership: who owns which pages and areas.

## Not planned

- The 3D map and extra map skins. Dropped, because they were look rather than help; see
  [decision-drop-3d-and-skins](docs/pages/decision-drop-3d-and-skins.md).

## Honest limits

Imports are read by pattern, not by a full language parser, and the README's "Honest limits" section says what that misses.
specdoctor shows that a page and the code disagree; it cannot tell you which one is right.
