import {
  CLIENT_SUBMISSION_SURFACES,
  surfaceTicketOutcome,
} from './submission-surface.util';

const settings = (integration: Record<string, unknown> | undefined) => ({
  task_integration: integration,
});

describe('surfaceTicketOutcome', () => {
  it('stamps nothing when the surface is unknown', () => {
    expect(
      surfaceTicketOutcome(
        settings({ enabled: true, create_from_wiki: false }),
        undefined,
      ),
    ).toEqual({});
  });

  it.each([
    ['no settings', null],
    ['undefined settings', undefined],
    ['no task integration', {}],
    ['a disabled integration', settings({ enabled: false })],
  ])('stamps nothing with %s', (_label, value) => {
    expect(surfaceTicketOutcome(value, 'wiki')).toEqual({});
  });

  it.each([
    ['missing', {}],
    ['true', { create_from_wiki: true }],
    ['null', { create_from_wiki: null }],
    ['a string', { create_from_wiki: 'false' }],
  ])('keeps creating tickets when the switch is %s', (_label, switches) => {
    expect(
      surfaceTicketOutcome(settings({ enabled: true, ...switches }), 'wiki'),
    ).toEqual({});
  });

  it.each([
    ['wiki', 'create_from_wiki', 'wiki'],
    ['task', 'create_from_tasks', 'task'],
    ['site_studio', 'create_from_site_studio', 'Site Studio'],
  ] as const)(
    'skips the ticket for a %s submission when its switch is off',
    (surface, setting, label) => {
      expect(
        surfaceTicketOutcome(
          settings({ enabled: true, [setting]: false }),
          surface,
        ),
      ).toEqual({
        task_creation_status: 'skipped',
        task_creation_detail: `Ticket creation is turned off for ${label} submissions`,
      });
    },
  );

  it('reads only the switch of its own surface', () => {
    const off = settings({ enabled: true, create_from_tasks: false });

    expect(surfaceTicketOutcome(off, 'wiki')).toEqual({});
    expect(surfaceTicketOutcome(off, 'site_studio')).toEqual({});
    expect(surfaceTicketOutcome(off, 'task')).toMatchObject({
      task_creation_status: 'skipped',
    });
  });
});

describe('CLIENT_SUBMISSION_SURFACES', () => {
  it('lets a client claim only the wiki surface', () => {
    expect(CLIENT_SUBMISSION_SURFACES).toEqual(['wiki']);
  });
});
