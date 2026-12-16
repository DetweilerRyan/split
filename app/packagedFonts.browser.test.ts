import { describe, expect, it } from 'vitest';

import { fontStylesheet } from './fonts';
import { packagedFamilies, unquoted } from './packagedFonts';

/**
 * Each family, weight and style a Google Fonts `css2` address asks for, as `family weight style`,
 * such as `Fraunces 600 italic`. A family's axes are `wght` or `ital,wght`, and each of its tuples
 * gives one value per axis.
 */
function stylesAskedFor(address: string): readonly string[] {
  return new URL(address).searchParams.getAll('family').flatMap((family) => {
    const [name = '', spec = ''] = family.split(':');
    const [axes = '', tuples = ''] = spec.split('@');
    const names = axes.split(',');
    return tuples.split(';').map((tuple) => {
      const values = new Map(names.map((axis, index) => [axis, tuple.split(',')[index]]));
      const style = values.get('ital') === '1' ? 'italic' : 'normal';
      return `${name} ${values.get('wght') ?? '400'} ${style}`;
    });
  });
}

describe('packagedFonts', () => {
  it('reads the styles a Google Fonts address asks for', () => {
    expect(
      stylesAskedFor(
        'https://fonts.googleapis.com/css2?family=Inter:wght@400;700&family=Lora:ital,wght@0,500;1,600',
      ),
    ).toStrictEqual(['Inter 400 normal', 'Inter 700 normal', 'Lora 500 normal', 'Lora 600 italic']);
  });

  // The setup file has loaded them, so the page's font set holds every face they declare.
  it('loads each family, weight and style the app asks Google Fonts for, and no other', () => {
    const loaded = new Set(
      Array.from(document.fonts, (face) => `${unquoted(face.family)} ${face.weight} ${face.style}`),
    );
    expect([...loaded].toSorted()).toStrictEqual(stylesAskedFor(fontStylesheet).toSorted());
  });

  it('names the families the app asks Google Fonts for', () => {
    const asked = new Set(stylesAskedFor(fontStylesheet).map((style) => style.split(/ \d/u)[0]));
    expect(asked).toStrictEqual(new Set(packagedFamilies));
  });
});
