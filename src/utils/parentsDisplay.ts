import type { FamilyMember } from '../types/wedding.ts';

function looksLikeMother(text: string): boolean {
  const t = text.trim().toLowerCase();
  return (
    t.startsWith('श्रीमती') ||
    t.startsWith('श्रीमति') ||
    t.startsWith('स्व. श्रीमती') ||
    t.startsWith('स्व० श्रीमती') ||
    t.startsWith('माता') ||
    t.startsWith('smt') ||
    t.startsWith('mrs') ||
    t.startsWith('mother')
  );
}

function looksLikeFather(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (looksLikeMother(t)) return false;
  return (
    t.startsWith('श्री ') ||
    t.startsWith('श्री.') ||
    t.startsWith('स्व. श्री') ||
    t.startsWith('स्व० श्री') ||
    t.startsWith('पिता') ||
    t.startsWith('shri') ||
    t.startsWith('mr') ||
    t.startsWith('father') ||
    t.startsWith('late shri')
  );
}

/**
 * Formats parent names as stacked lines under the groom/bride name:
 * Line 1 (top): Father's name first (with सुपुत्र/सुपुत्री prefix when applicable)
 * Line 2 (bottom): Mother's name below it
 *
 * Preserves explicit multi-line custom text if the user enters separate lines in the editor.
 */
export function formatParentsLines(
  rawText: string | undefined,
  members: FamilyMember[],
  defaultPrefix: 'सुपुत्र' | 'सुपुत्री'
): string[] {
  const trimmed = (rawText || '').trim();

  if (trimmed) {
    // Honor explicit line breaks entered by the user
    if (trimmed.includes('\n')) {
      const explicitLines = trimmed
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      if (explicitLines.length > 0) return explicitLines;
    }

    // Separate optional prefix like "सुपुत्र : " / "सुपुत्री : " / "S/o " / "D/o "
    const prefixMatch = trimmed.match(
      /^(सुपुत्र|सुपुत्री|पुत्र|पुत्री|चिरंजीव|आयुष्मती|s\/o|d\/o)\s*[:：\-]?\s*(.+)$/i
    );
    const prefixLabel = prefixMatch ? prefixMatch[1].trim() : '';
    const body = prefixMatch ? prefixMatch[2].trim() : trimmed;

    // Split pair connected by एवं / और / व / & / and
    const pairMatch = body.match(/^(.+?)\s+(?:एवं|और|व|&|and)\s+(.+)$/i);
    if (pairMatch) {
      let first = pairMatch[1].trim();
      let second = pairMatch[2].trim();

      // Always place Father first (top line) and Mother second (bottom line)
      if (looksLikeMother(first) && looksLikeFather(second)) {
        [first, second] = [second, first];
      }

      const line1 = prefixLabel ? `${prefixLabel} : ${first}` : first;
      const line2 =
        second.startsWith('एवं') ||
        second.startsWith('माता') ||
        second.toLowerCase().startsWith('mother')
          ? second
          : `एवं ${second}`;
      return [line1, line2];
    }

    return [trimmed];
  }

  // Fallback: derive from family members list (Father first on top, Mother second below)
  const pita = members
    .find(
      (m) =>
        m.relation.includes('पिता') ||
        m.relation.toLowerCase().includes('father')
    )
    ?.name?.trim();
  const mata = members
    .find(
      (m) =>
        m.relation.includes('माता') ||
        m.relation.toLowerCase().includes('mother')
    )
    ?.name?.trim();

  if (pita && mata) {
    return [`${defaultPrefix} : ${pita}`, `एवं ${mata}`];
  }
  if (pita) return [`${defaultPrefix} : ${pita}`];
  if (mata) return [`${defaultPrefix} : ${mata}`];
  return [];
}
