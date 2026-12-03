import type { SupabaseClient } from '@supabase/supabase-js';
import {
  applyInheritedAssetConfigs,
  loadInheritableAssetCustomFields,
  resolveInheritedAssetConfig,
  type IAssetConfigField,
  type IAssetCustomField,
} from './asset-config-inheritance';

const SPACE = 'space-1';

const element = (
  key: string,
  rules: Record<string, unknown>,
  type = 'asset',
): IAssetConfigField => ({
  field_key: key,
  field_type: type,
  validation_rules: rules,
});

const customField = (
  overrides: Partial<IAssetCustomField> & { asset?: Record<string, unknown> },
): IAssetCustomField => {
  const { asset, ...rest } = overrides;

  return {
    field_key: 'laptop',
    field_type: 'asset',
    space_id: null,
    is_active: true,
    is_deleted: false,
    validation_rules: { asset: asset ?? { schema_id: 'schema-org' } },
    ...rest,
  };
};

const mapped = element('device', {
  task_field: 'custom:laptop',
  asset: { schema_id: 'own-schema' },
});

const resolve = (
  field: IAssetConfigField,
  customFields: IAssetCustomField[],
  options: { fields?: IAssetConfigField[]; integrationEnabled?: boolean } = {},
) =>
  resolveInheritedAssetConfig({
    field,
    fields: options.fields ?? [field],
    customFields,
    integrationEnabled: options.integrationEnabled ?? true,
    targetSpaceId: SPACE,
  });

describe('resolveInheritedAssetConfig', () => {
  it.each([
    ['ticket integration is off', mapped, { integrationEnabled: false }],
    [
      'the element is not an asset field',
      element('note', { task_field: 'custom:laptop' }, 'text'),
      {},
    ],
    [
      'the element is mapped to a built-in task field',
      element('device', { task_field: 'title' }),
      {},
    ],
    [
      'the element is not mapped',
      element('device', { asset: { schema_id: 'own-schema' } }),
      {},
    ],
  ])('keeps the element own config when %s', (_label, field, options) => {
    const result = resolve(field, [customField({})], options);

    expect(result.inherited).toBe(false);
    expect(result.customField).toBeUndefined();
  });

  it('returns the element own asset config when nothing is inherited', () => {
    expect(resolve(mapped, [], { integrationEnabled: false }).config).toEqual({
      schema_id: 'own-schema',
    });
  });

  it('gives no config for an element without an asset object', () => {
    expect(
      resolve(element('device', { asset: 'bad' }), []).config,
    ).toBeUndefined();
  });

  it("takes the mapped custom field's config while integration is on", () => {
    const result = resolve(mapped, [customField({})]);

    expect(result).toMatchObject({
      inherited: true,
      config: { schema_id: 'schema-org', space_id: SPACE },
      customField: { field_key: 'laptop' },
    });
  });

  it("prefers the target space's own custom field over the org-wide one", () => {
    const result = resolve(mapped, [
      customField({}),
      customField({ space_id: SPACE, asset: { schema_id: 'schema-space' } }),
    ]);

    expect(result.config).toMatchObject({ schema_id: 'schema-space' });
  });

  it('keeps the space id the custom field names', () => {
    const result = resolve(mapped, [
      customField({ asset: { schema_id: 'schema-org', space_id: 'space-9' } }),
    ]);

    expect(result.config).toMatchObject({ space_id: 'space-9' });
  });

  it.each([
    ['inactive', { is_active: false }],
    ['deleted', { is_deleted: true }],
    ['of another space', { space_id: 'space-2' }],
    ['not an asset field', { field_type: 'text' }],
    ['missing a schema', { asset: { space_id: SPACE } }],
  ])('ignores a custom field that is %s', (_label, overrides) => {
    expect(resolve(mapped, [customField(overrides)]).inherited).toBe(false);
  });

  describe('when the custom field depends on another one', () => {
    const dependent = customField({
      asset: {
        schema_id: 'schema-org',
        depends_on: { source_field_key: 'room', relation: 'located_in' },
      },
    });

    it('points the dependency at the form element mapped to the parent', () => {
      const parent = element('room_picker', { task_field: 'custom:room' });
      const result = resolve(mapped, [dependent], {
        fields: [mapped, parent],
      });

      expect(result.config?.depends_on).toEqual({
        source_field_key: 'room_picker',
        relation: 'located_in',
      });
      expect(result.droppedDependencyKey).toBeUndefined();
    });

    it.each([
      ['no element is mapped to the parent', []],
      [
        'the parent element allows several assets',
        [element('room_picker', { task_field: 'custom:room' }, 'asset_multi')],
      ],
    ])('drops the dependency when %s', (_label, others) => {
      const result = resolve(mapped, [dependent], {
        fields: [mapped, ...others],
      });

      expect(result.inherited).toBe(true);
      expect(result.config).not.toHaveProperty('depends_on');
      expect(result.droppedDependencyKey).toBe('room');
    });

    it('never treats the element itself as its own parent', () => {
      const self = element('device', { task_field: 'custom:room' });
      const result = resolve({ ...mapped }, [dependent], { fields: [self] });

      expect(result.droppedDependencyKey).toBe('room');
    });
  });
});

describe('applyInheritedAssetConfigs', () => {
  it('replaces only the asset config of inheriting elements and keeps their other rules', () => {
    const plain = element('note', { max: 3 }, 'text');
    const [first, second] = applyInheritedAssetConfigs([mapped, plain], {
      customFields: [customField({})],
      integrationEnabled: true,
      targetSpaceId: SPACE,
    });

    expect(first).not.toBe(mapped);
    expect(first.validation_rules).toEqual({
      task_field: 'custom:laptop',
      asset: { schema_id: 'schema-org', space_id: SPACE },
    });
    expect(second).toBe(plain);
  });

  it('keeps every element as it is while integration is off', () => {
    const fields = [mapped];
    const result = applyInheritedAssetConfigs(fields, {
      customFields: [customField({})],
      integrationEnabled: false,
    });

    expect(result[0]).toBe(mapped);
  });

  it('looks the parent up in the given lookup fields', () => {
    const dependent = customField({
      asset: {
        schema_id: 'schema-org',
        depends_on: { source_field_key: 'room' },
      },
    });
    const parent = element('room_picker', { task_field: 'custom:room' });
    const [result] = applyInheritedAssetConfigs([mapped], {
      customFields: [dependent],
      integrationEnabled: true,
      targetSpaceId: SPACE,
      lookupFields: [mapped, parent],
    });

    expect(
      (result.validation_rules as { asset: Record<string, unknown> }).asset
        .depends_on,
    ).toEqual({ source_field_key: 'room_picker' });
  });
});

describe('loadInheritableAssetCustomFields', () => {
  type Resolved = { data: unknown; error: unknown };

  interface Chain {
    select: jest.Mock<Chain, [string]>;
    eq: jest.Mock<Chain, [string, string]>;
    in: jest.Mock<Promise<Resolved>, [string, string[]]>;
  }

  const query = (resolved: Resolved) => {
    const chain: Chain = {
      select: jest.fn<Chain, [string]>(),
      eq: jest.fn<Chain, [string, string]>(),
      in: jest.fn<Promise<Resolved>, [string, string[]]>(),
    };

    chain.select.mockReturnValue(chain);
    chain.eq.mockReturnValue(chain);
    chain.in.mockResolvedValue(resolved);

    const from = jest.fn<Chain, [string]>().mockReturnValue(chain);

    return { chain, from, client: { from } as unknown as SupabaseClient };
  };

  it.each([
    ['integration is off', [mapped], false],
    [
      'no element is an asset field',
      [element('note', { task_field: 'custom:x' }, 'text')],
      true,
    ],
    ['no asset element is mapped', [element('device', {})], true],
  ])('reads nothing when %s', async (_label, fields, enabled) => {
    const { client, from } = query({ data: [], error: null });

    await expect(
      loadInheritableAssetCustomFields(client, 'org-1', SPACE, fields, enabled),
    ).resolves.toEqual([]);
    expect(from).not.toHaveBeenCalled();
  });

  it("reads the organization's custom fields for each mapped key once", async () => {
    const { chain, client, from } = query({ data: [], error: null });

    await loadInheritableAssetCustomFields(
      client,
      'org-1',
      SPACE,
      [
        mapped,
        { ...mapped, field_key: 'device_2' },
        element('room', { task_field: 'custom:room' }, 'asset_multi'),
      ],
      true,
    );

    expect(from).toHaveBeenCalledWith('custom_fields');
    expect(chain.eq).toHaveBeenCalledWith('organization_id', 'org-1');
    expect(chain.in).toHaveBeenCalledWith('field_key', ['laptop', 'room']);
  });

  it("keeps only org-wide rows and the target space's own rows", async () => {
    const rows = [
      customField({}),
      customField({ space_id: SPACE }),
      customField({ space_id: 'space-2' }),
    ];
    const { client } = query({ data: rows, error: null });

    await expect(
      loadInheritableAssetCustomFields(client, 'org-1', SPACE, [mapped], true),
    ).resolves.toEqual([rows[0], rows[1]]);
  });

  it('gives null when the read fails', async () => {
    const { client } = query({ data: null, error: { message: 'down' } });

    await expect(
      loadInheritableAssetCustomFields(client, 'org-1', SPACE, [mapped], true),
    ).resolves.toBeNull();
  });
});
