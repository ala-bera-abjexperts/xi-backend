import 'reflect-metadata';
import { PERMISSIONS_KEY } from '../auth/decorators/require-permissions.decorator';
import { REQUIRE_FEATURE_KEY } from '../auth/decorators/require-feature.decorator';
import type { RequestUser } from '../auth/interfaces/request-user.interface';
import { runControllerContractSuite } from '../test/controller-contract.helper';
import { PortfolioSavedViewsController } from './portfolio-saved-views.controller';
import type { PortfolioSavedViewsService } from './portfolio-saved-views.service';

runControllerContractSuite({
  controller: PortfolioSavedViewsController,
  sourceFile: __filename.replace(/\.spec\.ts$/, '.ts'),
});

const user: RequestUser = {
  authUserId: 'auth-user-1',
  userId: 'user-1',
  email: 'user@example.com',
  organizationId: 'org-1',
  memberships: [],
};

const ROUTES = ['list', 'create', 'update', 'delete', 'setDefault'] as const;

describe('PortfolioSavedViewsController', () => {
  let service: Record<(typeof ROUTES)[number], jest.Mock>;
  let controller: PortfolioSavedViewsController;

  beforeEach(() => {
    service = {
      list: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({ id: 'view-1' }),
      update: jest.fn().mockResolvedValue({ id: 'view-1' }),
      delete: jest.fn().mockResolvedValue({ success: true }),
      setDefault: jest.fn().mockResolvedValue({ id: 'view-1' }),
    };
    controller = new PortfolioSavedViewsController(
      service as unknown as PortfolioSavedViewsService,
    );
  });

  it('lists with the caller organization and user, never a client value', async () => {
    await controller.list(user, 'portfolio-1');

    expect(service.list).toHaveBeenCalledWith('org-1', 'user-1', 'portfolio-1');
  });

  it('passes the body through on create', async () => {
    const dto = {
      portfolio_id: 'portfolio-1',
      name: 'Q1 roadmap',
      view_state: { zoom: 'month' },
      is_default: true,
    };

    await expect(controller.create(user, dto)).resolves.toEqual({
      id: 'view-1',
    });
    expect(service.create).toHaveBeenCalledWith('org-1', 'user-1', dto);
  });

  it('passes the route id and body on update', async () => {
    await controller.update(user, 'view-1', { name: 'Renamed' });

    expect(service.update).toHaveBeenCalledWith('org-1', 'user-1', 'view-1', {
      name: 'Renamed',
    });
  });

  it('returns the service answer on delete', async () => {
    await expect(controller.delete(user, 'view-1')).resolves.toEqual({
      success: true,
    });
    expect(service.delete).toHaveBeenCalledWith('org-1', 'user-1', 'view-1');
  });

  it('passes the route id on set-default', async () => {
    await controller.setDefault(user, 'view-1');

    expect(service.setDefault).toHaveBeenCalledWith(
      'org-1',
      'user-1',
      'view-1',
    );
  });

  console.log(
    'Reflect.getMetadata(REQUIRE_FEATURE_KEY, PortfolioSavedViewsController):',
    Reflect.getMetadata(REQUIRE_FEATURE_KEY, PortfolioSavedViewsController),
  );

  it('needs the portfolios licence feature for every route', () => {
    expect(
      Reflect.getMetadata(REQUIRE_FEATURE_KEY, PortfolioSavedViewsController),
    ).toEqual(['module_portfolios']);
  });

  it.each(ROUTES)('%s needs the view-portfolios permission', (route) => {
    expect(
      Reflect.getMetadata(
        PERMISSIONS_KEY,
        PortfolioSavedViewsController.prototype[route],
      ),
    ).toEqual({ permissions: ['can_view_portfolios'], any: false });
  });
});
