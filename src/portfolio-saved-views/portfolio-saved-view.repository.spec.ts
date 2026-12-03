import { BadRequestException } from '@nestjs/common';
import type { SupabaseAdminService } from '../supabase/supabase-admin.service';
import {
  PortfolioGanttSavedViewRepository,
  type PortfolioGanttSavedViewRow,
} from './portfolio-saved-view.repository';

const TABLE = 'portfolio_gantt_saved_views';

const row: PortfolioGanttSavedViewRow = {
  id: 'view-1',
  organization_id: 'org-1',
  user_id: 'user-1',
  portfolio_id: 'portfolio-1',
  name: 'Q1 roadmap',
  is_default: false,
  view_state: { zoom: 'month' },
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
};

type Chain = Record<string, jest.Mock> & {
  then: (onFulfilled: (value: unknown) => unknown) => Promise<unknown>;
};

// Every builder call returns the chain, and the chain itself can be awaited.
function buildChain(resolved: {
  data: unknown;
  error: { message: string } | null;
}): Chain {
  const chain = {
    then: (onFulfilled: (value: unknown) => unknown) =>
      Promise.resolve(resolved).then(onFulfilled),
  } as Chain;

  for (const method of [
    'select',
    'eq',
    'neq',
    'order',
    'insert',
    'update',
    'delete',
  ]) {
    chain[method] = jest.fn(() => chain);
  }
  chain.single = jest.fn().mockResolvedValue(resolved);
  chain.maybeSingle = jest.fn().mockResolvedValue(resolved);

  return chain;
}

describe('PortfolioGanttSavedViewRepository', () => {
  let mockFrom: jest.Mock;
  let repository: PortfolioGanttSavedViewRepository;

  beforeEach(() => {
    mockFrom = jest.fn();
    repository = new PortfolioGanttSavedViewRepository({
      getClient: () => ({ from: mockFrom }),
    } as unknown as SupabaseAdminService);
  });

  describe('findByUserAndPortfolio', () => {
    it('reads the user views of one portfolio, default first, then newest', async () => {
      const chain = buildChain({ data: [row], error: null });

      mockFrom.mockReturnValueOnce(chain);

      await expect(
        repository.findByUserAndPortfolio('user-1', 'portfolio-1'),
      ).resolves.toEqual([row]);
      expect(mockFrom).toHaveBeenCalledWith(TABLE);
      expect(chain.eq).toHaveBeenCalledWith('user_id', 'user-1');
      expect(chain.eq).toHaveBeenCalledWith('portfolio_id', 'portfolio-1');
      expect(chain.order.mock.calls).toEqual([
        ['is_default', { ascending: false }],
        ['updated_at', { ascending: false }],
      ]);
    });

    it('returns an empty list when the database returns no rows', async () => {
      mockFrom.mockReturnValueOnce(buildChain({ data: null, error: null }));

      await expect(
        repository.findByUserAndPortfolio('user-1', 'portfolio-1'),
      ).resolves.toEqual([]);
    });
  });

  describe('findById', () => {
    it('returns the row', async () => {
      const chain = buildChain({ data: row, error: null });

      mockFrom.mockReturnValueOnce(chain);

      await expect(repository.findById('view-1')).resolves.toEqual(row);
      expect(chain.eq).toHaveBeenCalledWith('id', 'view-1');
      expect(chain.maybeSingle).toHaveBeenCalled();
    });

    it('returns null when the view does not exist', async () => {
      mockFrom.mockReturnValueOnce(buildChain({ data: null, error: null }));

      await expect(repository.findById('missing')).resolves.toBeNull();
    });
  });

  describe('create', () => {
    it('inserts only the known columns and stores false when is_default is left out', async () => {
      const chain = buildChain({ data: row, error: null });

      mockFrom.mockReturnValueOnce(chain);

      await repository.create({
        organization_id: 'org-1',
        user_id: 'user-1',
        portfolio_id: 'portfolio-1',
        name: 'Q1 roadmap',
        view_state: { zoom: 'month' },
      });

      expect(chain.insert).toHaveBeenCalledWith({
        organization_id: 'org-1',
        user_id: 'user-1',
        portfolio_id: 'portfolio-1',
        name: 'Q1 roadmap',
        view_state: { zoom: 'month' },
        is_default: false,
      });
      expect(chain.single).toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('updates the one view by id and returns the saved row', async () => {
      const chain = buildChain({
        data: { ...row, name: 'Renamed' },
        error: null,
      });

      mockFrom.mockReturnValueOnce(chain);

      await expect(
        repository.update('view-1', { name: 'Renamed' }),
      ).resolves.toEqual({ ...row, name: 'Renamed' });
      expect(chain.update).toHaveBeenCalledWith({ name: 'Renamed' });
      expect(chain.eq).toHaveBeenCalledWith('id', 'view-1');
    });
  });

  describe('delete', () => {
    it('deletes the one view by id', async () => {
      const chain = buildChain({ data: null, error: null });

      mockFrom.mockReturnValueOnce(chain);

      await expect(repository.delete('view-1')).resolves.toBeUndefined();
      expect(chain.delete).toHaveBeenCalled();
      expect(chain.eq).toHaveBeenCalledWith('id', 'view-1');
    });
  });

  describe('unsetDefaultsForUserPortfolio', () => {
    it('clears only the current defaults of that user and portfolio', async () => {
      const chain = buildChain({ data: null, error: null });

      mockFrom.mockReturnValueOnce(chain);

      await repository.unsetDefaultsForUserPortfolio('user-1', 'portfolio-1');

      expect(chain.update).toHaveBeenCalledWith({ is_default: false });
      expect(chain.eq.mock.calls).toEqual([
        ['user_id', 'user-1'],
        ['portfolio_id', 'portfolio-1'],
        ['is_default', true],
      ]);
      expect(chain.neq).not.toHaveBeenCalled();
    });

    it('leaves the given view out', async () => {
      const chain = buildChain({ data: null, error: null });

      mockFrom.mockReturnValueOnce(chain);

      await repository.unsetDefaultsForUserPortfolio(
        'user-1',
        'portfolio-1',
        'view-1',
      );

      expect(chain.neq).toHaveBeenCalledWith('id', 'view-1');
    });
  });

  describe('database errors become a 400 with the database message', () => {
    const failed = { data: null, error: { message: 'connection lost' } };

    it.each([
      [
        'findByUserAndPortfolio',
        (r: PortfolioGanttSavedViewRepository) =>
          r.findByUserAndPortfolio('user-1', 'portfolio-1'),
      ],
      [
        'findById',
        (r: PortfolioGanttSavedViewRepository) => r.findById('view-1'),
      ],
      [
        'create',
        (r: PortfolioGanttSavedViewRepository) =>
          r.create({
            organization_id: 'org-1',
            user_id: 'user-1',
            portfolio_id: 'portfolio-1',
            name: 'Q1 roadmap',
            view_state: {},
          }),
      ],
      [
        'update',
        (r: PortfolioGanttSavedViewRepository) =>
          r.update('view-1', { name: 'Renamed' }),
      ],
      ['delete', (r: PortfolioGanttSavedViewRepository) => r.delete('view-1')],
      [
        'unsetDefaultsForUserPortfolio',
        (r: PortfolioGanttSavedViewRepository) =>
          r.unsetDefaultsForUserPortfolio('user-1', 'portfolio-1'),
      ],
    ])('%s', async (_name, call) => {
      mockFrom.mockReturnValueOnce(buildChain(failed));

      await expect(call(repository)).rejects.toThrow(
        new BadRequestException('connection lost'),
      );
    });
  });
});
