# Comment text contract

Comments keep the existing encoded `body` in storage and in edit requests.
Creating or updating a comment still strips submitted HTML through `strip_html`.
The API also returns a read-only `display_body`, decoded once for readers.

Both comment views render `display_body` through Angular text interpolation,
with `body` as a compatibility fallback. They never render it as HTML. The edit
form continues to submit `body`, so a saved `&lt;strong&gt;` example survives a
later edit instead of being parsed as markup and lost.

This is a presentation change. Existing stored comments need no migration.
`strip_html` must continue to return the encoded form; do not unescape values on
the create/update path.
