/**
 * Replaces placeholders in a template string with provided values
 */
export const hydrateTemplate = (
  template: string,
  replacements: Record<string, string>,
): string => {
  let hydratedTemplate = template
  for (const [placeholder, value] of Object.entries(replacements)) {
    // A string replacement lets replaceAll interpret `$&`, `$$`, etc. as
    // patterns; the minified decrypt bundle contains such sequences. Returning
    // the value from a function inserts it verbatim.
    hydratedTemplate = hydratedTemplate.replaceAll(placeholder, () => value)
  }
  return hydratedTemplate
}
