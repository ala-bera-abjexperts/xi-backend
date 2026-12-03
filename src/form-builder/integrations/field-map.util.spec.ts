import { applyFieldMap, summarizeAll, toText } from './field-map.util';

const OPTIONS = [
  { value: 'option_1', label: 'Option 1' },
  { value: 'option_2', label: 'Option 2' },
  { value: 3, label: 'Three' },
];

describe('toText', () => {
  it.each([null, undefined])('gives an empty text for %s', (value) => {
    expect(toText(value)).toBe('');
  });

  it.each([
    ['a string', 'hello', 'hello'],
    ['a number', 42, '42'],
    ['a boolean', false, 'false'],
    ['a list', ['a', '', 'b'], 'a, b'],
    ['an object with a label', { label: 'Red', value: 'red' }, 'Red'],
    ['an object with a name', { name: 'Acme' }, 'Acme'],
    ['an object with a string value', { value: 'v1' }, 'v1'],
    ['an object with a number value', { value: 7 }, '7'],
    ['any other object', { a: 'x', b: { label: 'y' } }, 'x, y'],
  ])('writes %s as plain text', (_label, value, text) => {
    expect(toText(value)).toBe(text);
  });

  it.each(['signature', 'camera'])(
    'gives the url of a %s, never its data',
    (fieldType) => {
      expect(
        toText({ url: 'https://cdn/x.png', data: 'base64…' }, fieldType),
      ).toBe('https://cdn/x.png');
      expect(toText({ data: 'base64…' }, fieldType)).toBe('[attachment]');
    },
  );

  it('lists uploaded files by url, else name, else the plain string', () => {
    expect(
      toText(
        [
          { url: 'https://cdn/a.pdf', name: 'a.pdf' },
          { name: 'b.pdf' },
          'c.pdf',
          {},
        ],
        'file_upload',
      ),
    ).toBe('https://cdn/a.pdf, b.pdf, c.pdf');
  });

  it('accepts a single uploaded file that is not in a list', () => {
    expect(toText({ name: 'one.pdf' }, 'file_upload')).toBe('one.pdf');
  });

  it('joins a full name and leaves out a missing part', () => {
    expect(toText({ first: 'Ada', last: 'Lovelace' }, 'full_name')).toBe(
      'Ada Lovelace',
    );
    expect(toText({ first: 'Ada' }, 'full_name')).toBe('Ada');
  });

  it('writes a date range with an arrow', () => {
    expect(
      toText({ start: '2026-01-01', end: '2026-01-31' }, 'date_range'),
    ).toBe('2026-01-01 → 2026-01-31');
    expect(toText({ start: '2026-01-01' }, 'date_range')).toBe('2026-01-01');
  });

  it('joins the filled parts of an address', () => {
    expect(
      toText(
        { street: 'Main St 1', city: 'Berlin', zip: '', country: 'DE' },
        'address',
      ),
    ).toBe('Main St 1, Berlin, DE');
  });

  it.each(['asset', 'asset_multi'])(
    'names %s ids by their first 8 characters only',
    (fieldType) => {
      expect(
        toText(['0123456789abcdef', '', 'fedcba9876543210'], fieldType),
      ).toBe('Asset 01234567, Asset fedcba98');
      expect(toText('0123456789abcdef', fieldType)).toBe('Asset 01234567');
    },
  );

  it('shows the label of a chosen option instead of its stored value', () => {
    expect(toText('option_2', 'select', OPTIONS)).toBe('Option 2');
    expect(toText(3, 'radio', OPTIONS)).toBe('Three');
  });

  it('shows labels for several chosen options and keeps an unknown one as it is', () => {
    expect(toText(['option_1', 'other', 3], 'checkbox', OPTIONS)).toBe(
      'Option 1, other, Three',
    );
  });

  it('keeps the stored value when no option matches', () => {
    expect(toText('missing', 'select', OPTIONS)).toBe('missing');
  });

  it('ignores options that are not a list', () => {
    expect(toText('option_1', 'select', { option_1: 'Option 1' })).toBe(
      'option_1',
    );
  });
});

describe('applyFieldMap', () => {
  const snapshot = [
    { field_key: 'name', field_type: 'full_name' },
    { field_key: 'color', field_type: 'select', options: OPTIONS },
    { field_key: 'note', field_type: 'text' },
  ];
  const data = {
    name: { first: 'Ada', last: 'Lovelace' },
    color: 'option_1',
    note: 'Hi',
  };

  it('fills a template, with or without spaces inside the braces', () => {
    expect(
      applyFieldMap(
        [{ target: 'title', template: 'New: {{name}} likes {{ color }}' }],
        data,
        snapshot,
      ),
    ).toEqual({ title: 'New: Ada Lovelace likes Option 1' });
  });

  it('copies a single answer by its source key', () => {
    expect(
      applyFieldMap([{ target: 'body', source: 'note' }], data, snapshot),
    ).toEqual({ body: 'Hi' });
  });

  it('writes an empty text for an unknown key', () => {
    expect(
      applyFieldMap(
        [
          { target: 'title', template: '[{{missing}}]' },
          { target: 'body', source: 'missing' },
        ],
        data,
        snapshot,
      ),
    ).toEqual({ title: '[]', body: '' });
  });

  it('skips rows without a target and rows with neither source nor template', () => {
    expect(
      applyFieldMap(
        [
          { target: '', source: 'note' },
          { target: 'empty' },
          { target: 'blank', template: '' },
        ],
        data,
        snapshot,
      ),
    ).toEqual({});
  });

  it('prefers the template over the source on the same row', () => {
    expect(
      applyFieldMap(
        [{ target: 't', source: 'note', template: 'Note: {{note}}' }],
        data,
        snapshot,
      ),
    ).toEqual({ t: 'Note: Hi' });
  });

  it.each([
    ['no mapping', null],
    ['an undefined mapping', undefined],
  ])('gives an empty map for %s', (_label, map) => {
    expect(applyFieldMap(map, data, snapshot)).toEqual({});
  });

  it('falls back to plain text when the snapshot is not a list', () => {
    expect(
      applyFieldMap([{ target: 'c', source: 'color' }], data, null),
    ).toEqual({ c: 'option_1' });
  });
});

describe('summarizeAll', () => {
  const snapshot = [
    { field_key: 'email', label: 'Email', field_type: 'email' },
    { field_key: 'color', label: 'Colour', options: OPTIONS },
    { field_key: 'empty', label: 'Empty' },
  ];

  it('writes one "- Label: value" line per answer', () => {
    expect(
      summarizeAll(
        { email: 'a@b.co', color: 'option_2', extra: 'x' },
        snapshot,
      ),
    ).toBe('- Email: a@b.co\n- Colour: Option 2\n- extra: x');
  });

  it('leaves out empty answers', () => {
    expect(
      summarizeAll({ email: 'a@b.co', empty: '', color: null }, snapshot),
    ).toBe('- Email: a@b.co');
  });

  it('stops at the line limit', () => {
    const data = Object.fromEntries(
      Array.from({ length: 5 }, (_, i) => [`k${i}`, `v${i}`]),
    );

    expect(summarizeAll(data, [], 2).split('\n')).toEqual([
      '- k0: v0',
      '- k1: v1',
    ]);
  });

  it('gives an empty text for no answers', () => {
    expect(summarizeAll({}, snapshot)).toBe('');
  });
});
