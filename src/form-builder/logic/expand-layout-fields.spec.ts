import {
  expandLayoutFields,
  type LayoutExpandableField,
} from './expand-layout-fields';

const field = (
  overrides: Partial<LayoutExpandableField> = {},
): LayoutExpandableField => ({
  field_key: 'name',
  field_type: 'text',
  label: 'Name',
  required: true,
  is_hidden: false,
  read_only: false,
  options: null,
  validation_rules: null,
  ...overrides,
});

const layout = (
  cells: unknown,
  overrides: Partial<LayoutExpandableField> = {},
) =>
  field({
    field_key: 'grid',
    field_type: 'layout',
    label: 'Grid',
    required: false,
    is_hidden: true,
    read_only: true,
    options: { cells },
    ...overrides,
  });

describe('expandLayoutFields', () => {
  it('returns the fields unchanged when there is no layout', () => {
    const fields = [
      field(),
      field({ field_key: 'email', field_type: 'email' }),
    ];

    expect(expandLayoutFields(fields)).toEqual(fields);
  });

  it('adds each layout cell after the original fields, keyed by its position', () => {
    const fields = [
      field(),
      layout([
        [
          { type: 'email', label: 'Email' },
          { type: 'number', label: 'Age' },
        ],
        [{ type: 'date', label: 'Born' }],
      ]),
    ];

    const result = expandLayoutFields(fields);

    expect(result.slice(0, 2)).toEqual(fields);
    expect(
      result.slice(2).map(({ field_key, field_type, label }) => ({
        field_key,
        field_type,
        label,
      })),
    ).toEqual([
      { field_key: 'grid__cell_r0_c0', field_type: 'email', label: 'Email' },
      { field_key: 'grid__cell_r0_c1', field_type: 'number', label: 'Age' },
      { field_key: 'grid__cell_r1_c0', field_type: 'date', label: 'Born' },
    ]);
  });

  it("uses a cell's own key when it has one", () => {
    const result = expandLayoutFields([
      layout([[{ type: 'text', fieldKey: 'company' }, { type: 'text' }]]),
    ]);

    expect(result.map((item) => item.field_key)).toEqual([
      'grid',
      'company',
      'grid__cell_r0_c1',
    ]);
  });

  it("reads a cell's own settings", () => {
    const [, cell] = expandLayoutFields([
      layout([
        [
          {
            type: 'select',
            label: 'Size',
            required: true,
            options: [{ value: 's', label: 'Small' }],
            validationRules: { min: 1 },
          },
        ],
      ]),
    ]);

    expect(cell).toMatchObject({
      required: true,
      options: [{ value: 's', label: 'Small' }],
      validation_rules: { min: 1 },
    });
  });

  it('falls back to the old defaults for a cell without settings', () => {
    const [, cell] = expandLayoutFields([layout([[{ type: 'text' }]])]);

    expect(cell).toMatchObject({
      label: '',
      required: false,
      is_hidden: false,
      read_only: false,
      options: null,
      validation_rules: null,
    });
  });

  it('keeps the other columns of the layout row on its cells', () => {
    const [, cell] = expandLayoutFields([
      {
        ...layout([[{ type: 'text' }]]),
        id: 'row-1',
        form_id: 'form-1',
      } as LayoutExpandableField & {
        id: string;
        form_id: string;
      },
    ]);

    expect(cell).toMatchObject({ id: 'row-1', form_id: 'form-1' });
  });

  it('skips cells without a type and empty or missing rows', () => {
    const result = expandLayoutFields([
      layout([[null, {}, { label: 'No type' }], null, [], [{ type: 'text' }]]),
    ]);

    expect(result.map((item) => item.field_key)).toEqual([
      'grid',
      'grid__cell_r3_c0',
    ]);
  });

  it.each([
    ['no options', null],
    ['options without cells', { columns: 2 }],
  ])('adds nothing for a layout with %s', (_label, options) => {
    const fields = [layout(undefined, { options })];

    expect(expandLayoutFields(fields)).toEqual(fields);
  });

  it('expands every layout of the form', () => {
    const result = expandLayoutFields([
      layout([[{ type: 'text' }]]),
      layout([[{ type: 'email' }]], { field_key: 'second' }),
    ]);

    expect(result.map((item) => item.field_key)).toEqual([
      'grid',
      'second',
      'grid__cell_r0_c0',
      'second__cell_r0_c0',
    ]);
  });

  it('does not change the list it was given', () => {
    const fields = [layout([[{ type: 'text' }]])];
    const before = JSON.stringify(fields);

    expandLayoutFields(fields);

    expect(fields).toHaveLength(1);
    expect(JSON.stringify(fields)).toBe(before);
  });
});
