// Canopy link aliases end up in the iframe URL path (`/c/<alias>`), so only
// plain slugs pass. This lives apart from canopyService because brandService,
// which the first screen loads, checks the alias on the brand record; importing
// canopyService there would put the Canopy loader in the first screen's bundle.
const ALIAS_RE = /^[A-Za-z0-9-]{1,64}$/;

export const isValidCanopyAlias = (alias: unknown): alias is string =>
  typeof alias === 'string' && ALIAS_RE.test(alias);
