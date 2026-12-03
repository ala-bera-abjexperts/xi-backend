import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PortfoliosService } from '../portfolios/portfolios.service';
import type {
  PortfolioGanttSavedViewRepository,
  PortfolioGanttSavedViewRow,
} from './portfolio-saved-view.repository';
import { PortfolioSavedViewsService } from './portfolio-saved-views.service';

const ORG = 'org-1';
const USER = 'user-1';
const PORTFOLIO = 'portfolio-1';
const VIEW = 'view-1';

const view = (
  over: Partial<PortfolioGanttSavedViewRow> = {},
): PortfolioGanttSavedViewRow => ({
  id: VIEW,
  organization_id: ORG,
  user_id: USER,
  portfolio_id: PORTFOLIO,
  name: 'Q1 roadmap',
  is_default: false,
  view_state: { zoom: 'month' },
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...over,
});

type RepoMock = Record<
  | 'findByUserAndPortfolio'
  | 'findById'
  | 'create'
  | 'update'
  | 'delete'
  | 'unsetDefaultsForUserPortfolio',
  jest.Mock
>;

describe('PortfolioSavedViewsService', () => {
  let repo: RepoMock;
  let portfolios: {
    assertPortfolioModuleEnabled: jest.Mock;
    getById: jest.Mock;
  };
  let service: PortfolioSavedViewsService;

  beforeEach(() => {
    repo = {
      findByUserAndPortfolio: jest.fn().mockResolvedValue([view()]),
      findById: jest.fn().mockResolvedValue(view()),
      create: jest.fn().mockResolvedValue(view()),
      update: jest.fn().mockResolvedValue(view()),
      delete: jest.fn().mockResolvedValue(undefined),
      unsetDefaultsForUserPortfolio: jest.fn().mockResolvedValue(undefined),
    };
    portfolios = {
      assertPortfolioModuleEnabled: jest.fn().mockResolvedValue(undefined),
      getById: jest.fn().mockResolvedValue({ id: PORTFOLIO }),
    };
    service = new PortfolioSavedViewsService(
      repo as unknown as PortfolioGanttSavedViewRepository,
      portfolios as unknown as PortfoliosService,
    );
  });

  describe('list', () => {
    it('returns the user views of a portfolio in the organization', async () => {
      await expect(service.list(ORG, USER, PORTFOLIO)).resolves.toEqual([
        view(),
      ]);

      expect(portfolios.getById).toHaveBeenCalledWith(ORG, PORTFOLIO);
      expect(repo.findByUserAndPortfolio).toHaveBeenCalledWith(USER, PORTFOLIO);
    });

    it('returns an empty list when the user has no views', async () => {
      repo.findByUserAndPortfolio.mockResolvedValue([]);

      await expect(service.list(ORG, USER, PORTFOLIO)).resolves.toEqual([]);
    });

    it('refuses a portfolio of another organization', async () => {
      portfolios.getById.mockRejectedValue(
        new NotFoundException('Portfolio not found'),
      );

      await expect(service.list(ORG, USER, PORTFOLIO)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.findByUserAndPortfolio).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    const dto = {
      portfolio_id: PORTFOLIO,
      name: 'Q1 roadmap',
      view_state: { zoom: 'month' },
    };

    it('saves a view that is not the default when is_default is left out', async () => {
      await service.create(ORG, USER, dto);

      expect(repo.unsetDefaultsForUserPortfolio).not.toHaveBeenCalled();
      expect(repo.create).toHaveBeenCalledWith({
        organization_id: ORG,
        user_id: USER,
        portfolio_id: PORTFOLIO,
        name: 'Q1 roadmap',
        view_state: { zoom: 'month' },
        is_default: false,
      });
    });

    it('clears the other defaults before saving a new default view', async () => {
      await service.create(ORG, USER, { ...dto, is_default: true });

      expect(repo.unsetDefaultsForUserPortfolio).toHaveBeenCalledWith(
        USER,
        PORTFOLIO,
      );
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ is_default: true }),
      );
      expect(
        repo.unsetDefaultsForUserPortfolio.mock.invocationCallOrder[0],
      ).toBeLessThan(repo.create.mock.invocationCallOrder[0]);
    });

    it('keeps the old default when is_default is false', async () => {
      await service.create(ORG, USER, { ...dto, is_default: false });

      expect(repo.unsetDefaultsForUserPortfolio).not.toHaveBeenCalled();
    });

    it('creates nothing for a portfolio that is not found', async () => {
      portfolios.getById.mockRejectedValue(
        new NotFoundException('Portfolio not found'),
      );

      await expect(service.create(ORG, USER, dto)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.unsetDefaultsForUserPortfolio).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('sends only the fields that were given', async () => {
      await service.update(ORG, USER, VIEW, { name: 'Renamed' });

      expect(repo.update).toHaveBeenCalledWith(VIEW, { name: 'Renamed' });
      expect(repo.unsetDefaultsForUserPortfolio).not.toHaveBeenCalled();
    });

    it('replaces the view state', async () => {
      await service.update(ORG, USER, VIEW, { view_state: { zoom: 'week' } });

      expect(repo.update).toHaveBeenCalledWith(VIEW, {
        view_state: { zoom: 'week' },
      });
    });

    it('clears the other defaults, except this view, when it becomes the default', async () => {
      await service.update(ORG, USER, VIEW, { is_default: true });

      expect(repo.unsetDefaultsForUserPortfolio).toHaveBeenCalledWith(
        USER,
        PORTFOLIO,
        VIEW,
      );
      expect(repo.update).toHaveBeenCalledWith(VIEW, { is_default: true });
    });

    it('does not clear other defaults when the view stops being the default', async () => {
      await service.update(ORG, USER, VIEW, { is_default: false });

      expect(repo.unsetDefaultsForUserPortfolio).not.toHaveBeenCalled();
      expect(repo.update).toHaveBeenCalledWith(VIEW, { is_default: false });
    });

    it.each([
      ['is missing', null],
      ['belongs to another organization', view({ organization_id: 'org-2' })],
      ['belongs to another user', view({ user_id: 'user-2' })],
    ])('answers not found when the view %s', async (_case, row) => {
      repo.findById.mockResolvedValue(row);

      await expect(
        service.update(ORG, USER, VIEW, { name: 'Renamed' }),
      ).rejects.toThrow(new NotFoundException('Saved view not found'));
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    it('deletes the user own view', async () => {
      await expect(service.delete(ORG, USER, VIEW)).resolves.toEqual({
        success: true,
      });
      expect(repo.delete).toHaveBeenCalledWith(VIEW);
    });

    it('does not delete a view of another user', async () => {
      repo.findById.mockResolvedValue(view({ user_id: 'user-2' }));

      await expect(service.delete(ORG, USER, VIEW)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(repo.delete).not.toHaveBeenCalled();
    });
  });

  describe('setDefault', () => {
    it('makes the view the only default of its portfolio', async () => {
      await service.setDefault(ORG, USER, VIEW);

      expect(repo.unsetDefaultsForUserPortfolio).toHaveBeenCalledWith(
        USER,
        PORTFOLIO,
        VIEW,
      );
      expect(repo.update).toHaveBeenCalledWith(VIEW, { is_default: true });
    });

    it('refuses a view that has no portfolio', async () => {
      repo.findById.mockResolvedValue(view({ portfolio_id: null }));

      await expect(service.setDefault(ORG, USER, VIEW)).rejects.toThrow(
        new NotFoundException('Saved view is not associated with a portfolio'),
      );
      expect(repo.unsetDefaultsForUserPortfolio).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    });
  });

  describe('when the portfolio module is off', () => {
    beforeEach(() => {
      portfolios.assertPortfolioModuleEnabled.mockRejectedValue(
        new ForbiddenException(
          'Portfolio module is not enabled for this organization',
        ),
      );
    });

    it.each([
      ['list', (s: PortfolioSavedViewsService) => s.list(ORG, USER, PORTFOLIO)],
      [
        'create',
        (s: PortfolioSavedViewsService) =>
          s.create(ORG, USER, {
            portfolio_id: PORTFOLIO,
            name: 'Q1 roadmap',
            view_state: {},
          }),
      ],
      [
        'update',
        (s: PortfolioSavedViewsService) =>
          s.update(ORG, USER, VIEW, { name: 'Renamed' }),
      ],
      ['delete', (s: PortfolioSavedViewsService) => s.delete(ORG, USER, VIEW)],
      [
        'setDefault',
        (s: PortfolioSavedViewsService) => s.setDefault(ORG, USER, VIEW),
      ],
    ])('%s stops before reading or writing views', async (_name, call) => {
      await expect(call(service)).rejects.toBeInstanceOf(ForbiddenException);

      for (const fn of Object.values(repo)) {
        expect(fn).not.toHaveBeenCalled();
      }
    });
  });
});
