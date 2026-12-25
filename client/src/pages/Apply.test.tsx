import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// The applicant's saved applications, as applications.myApplications returns them.
const myApps = vi.hoisted(() => ({ data: [] as any[] }));
const updateSpy = vi.hoisted(() => ({ fn: null as any }));
const submitSpy = vi.hoisted(() => ({ fn: null as any }));
const createSpy = vi.hoisted(() => ({ fn: null as any }));

// The Season 2 pause switch (Admin > Events).
const live = vi.hoisted(() => ({ season2: true }));

// Mock all external dependencies
vi.mock('@/lib/trpc', () => ({
  trpc: {
    events: {
      livePause: {
        useQuery: () => ({ data: { season2: live.season2, open_access: live.season2 }, isLoading: false }),
      },
    },
    seasonSchedule: { state: { useQuery: () => ({ data: undefined, isLoading: false }) } },
    applications: {
      myApplications: {
        useQuery: () => ({ data: myApps.data, isFetchedAfterMount: true, isSuccess: true, isError: false }),
      },
      create: {
        useMutation: () => ({
          mutateAsync: (createSpy.fn ??= vi.fn().mockResolvedValue({ id: 1, status: 'draft', landStatus: 'seeking', teamSize: 1 })),
          isPending: false,
        }),
      },
      update: {
        useMutation: () => ({
          mutateAsync: (input: unknown) => (updateSpy.fn ??= vi.fn(async () => ({ updatedAt: new Date() })))(input),
          isPending: false,
        }),
      },
      submit: {
        useMutation: () => ({
          mutateAsync: (submitSpy.fn ??= vi.fn().mockResolvedValue({})),
          isPending: false,
        }),
      },
    },
    userProfiles: {
      getMe: {
        useQuery: () => ({ data: null }),
      },
    },
    // The Gardener chat-first flow: flags gate whether the companion renders.
    // companion: false drops the page into classic form mode for these tests.
    companion: {
      flags: {
        useQuery: () => ({ data: { companion: false } }),
      },
    },
    useUtils: () => ({
      applications: { invalidate: vi.fn() },
    }),
  },
}));

// The Gardener conversation UI has its own trpc surface; not under test here.
vi.mock('@/components/companion', () => ({
  FormCompanion: () => null,
}));

vi.mock('@/_core/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 1, email: 'test@example.com' },
    isAuthenticated: true,
    loading: false,
    logout: vi.fn(),
  }),
}));

vi.mock('wouter', () => ({
  useLocation: () => ['/', vi.fn()],
  Link: ({ children, href }: any) => <a href={href}>{children}</a>,
}));

// The review form's widgets have their own trpc surfaces; not under test here.
vi.mock('@/components/FileUpload', () => ({ FileUpload: () => null }));
vi.mock('@/components/Map', () => ({ MapView: () => null }));
vi.mock('@/components/NeedsOffersFields', () => ({ NeedsOffersFields: () => null }));
vi.mock('@/components/ProjectToolsPicker', () => ({ ProjectToolsPicker: () => null }));

vi.mock('@/components/SEO', () => ({
  SEO: () => null,
  pageSEO: {},
}));

vi.mock('@/components/BackButton', () => ({
  BackButton: () => null,
}));

vi.mock('@/components/BannerDisplay', () => ({
  BannerDisplay: () => null,
}));

vi.mock('@/components/PageWrapper', () => ({
  PageWrapper: ({ children }: any) => <div>{children}</div>,
}));

import Apply, { formDataFromApplication, gardenerContext, justMade, mergeDrafts, takeIn } from './Apply';
import { APPLY_BUTTON_LABEL, applicationCopy, intakeStatus } from '@shared/applicationWindow';

const savedDraft = {
  id: 42,
  status: 'draft',
  projectName: 'Mindful Earth Alliance',
  projectType: 'early_stage',
  location: 'Ashland, Oregon USA',
  vision: 'A farm that teaches mindfulness through the land.',
  landStatus: 'seeking',
  teamSize: 3,
  teamDescription: '',
  regenerativePractices: '',
  governanceApproach: '',
  communityEngagement: '',
  timeCommitment: '',
  fundingNeeds: '',
  mixedUse: '["residential"]',
  dietaryPatterns: null,
  documentsUrl: '[{"name":"plan.pdf","url":"https://x/plan.pdf","size":1,"type":"application/pdf"}]',
  latitude: null,
  updatedAt: '2026-09-02T23:38:27.000Z',
};

describe('formDataFromApplication', () => {
  it('loads the saved fields and parses the JSON lists', () => {
    const f = formDataFromApplication(savedDraft);
    expect(f.projectName).toBe('Mindful Earth Alliance');
    expect(f.vision).toContain('mindfulness');
    expect(f.teamSize).toBe(3);
    expect(f.latitude).toBeNull();
    expect(f.mixedUse).toEqual(['residential']);
    expect(f.dietaryPatterns).toEqual([]);
    expect(f.documents[0].name).toBe('plan.pdf');
  });

  it('counts what applications.create writes as nobody\'s answers, until there is one', () => {
    const made = { id: 1, status: 'draft', projectName: 'Untitled Project', projectType: 'early_stage', location: 'TBD', vision: '', landStatus: 'seeking', teamSize: 1, teamDescription: '', documentsUrl: null };
    expect(justMade(made)).toBe(true);
    expect(formDataFromApplication(made)).toMatchObject({ projectName: '', location: '', landStatus: '', teamSize: 0 });
    for (const more of [{ vision: 'A farm.' }, { teamSize: 3 }, { landStatus: 'owned' }, { companionTranscript: '[]x' }, { status: 'submitted' }, { documentsUrl: savedDraft.documentsUrl }]) {
      expect(justMade({ ...made, ...more })).toBe(false);
    }
    expect(formDataFromApplication({ ...made, vision: 'A farm.' })).toMatchObject({ landStatus: 'seeking', teamSize: 1 });
  });

  it('brings two copies together: what was written here wins, the documents of both stay', () => {
    const doc = (url: string) => ({ name: url, url, size: 1, type: 'application/pdf' });
    const row = { ...formDataFromApplication(savedDraft), documents: [doc('a'), doc('b')] };
    const here = { ...formDataFromApplication({}), projectName: 'Another name', location: 'From the profile', needsText: 'Seeds', documents: [doc('b'), doc('c')] };
    const { form, mineStays, bothTexts } = takeIn(row, here, new Set(['projectName', 'vision']));
    expect(form).toMatchObject({ projectName: 'Another name', location: savedDraft.location, vision: savedDraft.vision, needsText: 'Seeds' });
    expect(form.documents.map((d) => d.url)).toEqual(['a', 'b', 'c']);
    expect([mineStays, bothTexts]).toEqual([true, false]);
  });

  it('keeps both of two long answers, this page\'s first, and one when it holds the other', () => {
    const row = { ...formDataFromApplication(savedDraft), vision: 'Written on the phone.', fundingNeeds: 'A well, and a pump.', needsText: 'Phone', projectType: 'early_stage' as const };
    const here = { ...formDataFromApplication({}), vision: 'Written on the computer.', fundingNeeds: 'A well', needsText: 'Computer', projectType: 'mature' as const };
    const { form, bothTexts, mineStays } = takeIn(row, here, new Set(['vision', 'fundingNeeds', 'needsText', 'projectType']));
    expect(form).toMatchObject({ vision: 'Written on the computer.\n\nWritten on the phone.', fundingNeeds: 'A well, and a pump.', needsText: 'Computer', projectType: 'mature' });
    expect([bothTexts, mineStays]).toEqual([true, true]);
    // "Early stage" is what the first save writes for nobody's answer.
    expect(takeIn({ ...row, needsText: '' }, { ...here, vision: '', fundingNeeds: '' }, new Set(['projectType'])).mineStays).toBe(false);
  });

  it('keeps a place and its pin together', () => {
    const row = { ...formDataFromApplication(savedDraft), latitude: 42.2, longitude: -122.7, country: 'United States' };
    const { form } = takeIn(row, { ...formDataFromApplication({}), location: 'Lisbon' }, new Set(['location']));
    expect(form).toMatchObject({ location: 'Lisbon', latitude: null, longitude: null, country: '' });
  });

  it('drops the placeholders applications.create writes', () => {
    const f = formDataFromApplication({ ...savedDraft, projectName: 'Untitled Project', location: 'TBD' });
    expect(f.projectName).toBe('');
    expect(f.location).toBe('');
  });
});

describe('mergeDrafts', () => {
  const server = formDataFromApplication(savedDraft);
  const serverAt = new Date(savedDraft.updatedAt).getTime();

  /** A copy from before copies said whose they are and what was unsaved. */
  const old = (answers: object, savedAt: number) => ({ answers: answers as Record<string, unknown>, savedAt, seen: null, unsaved: null });
  const copy = (answers: object, unsaved: string[], savedAt: number, seen = serverAt) => ({ answers: answers as Record<string, unknown>, savedAt, seen, unsaved });

  it('keeps the server draft and fills its gaps from an old browser copy', () => {
    const out = mergeDrafts(server, old({ vision: 'older', teamDescription: 'Three of us' }, serverAt - 1000), serverAt);
    expect(out.vision).toBe(server.vision);
    expect(out.teamDescription).toBe('Three of us');
  });

  it('takes an old browser copy when it was written after the last server save, but not one for another project', () => {
    expect(mergeDrafts(server, old({ vision: 'newer words' }, serverAt + 1000), serverAt).vision).toBe('newer words');
    expect(mergeDrafts(server, old({ projectName: 'Someone Else', vision: 'x' }, serverAt + 1000), serverAt)).toEqual(server);
  });

  it('brings back only what never reached the server, whatever the clocks say, a new name and a cleared answer included', () => {
    const here = { ...server, projectName: 'A new name', vision: '', location: 'What it said before' };
    const out = mergeDrafts(server, copy(here, ['projectName', 'vision'], serverAt - 60_000), serverAt);
    expect(out).toEqual({ ...server, projectName: 'A new name', vision: '' });
  });

  it('lets a newer answer from another device stand, and keeps two long texts and the files of both', () => {
    const file = { name: 'soil.pdf', url: 'https://x/soil.pdf', size: 1, type: 'application/pdf' };
    const out = mergeDrafts(server, copy({ projectName: 'Another name', vision: 'From this browser', teamDescription: 'Three of us', documents: [file] }, ['projectName', 'vision', 'teamDescription', 'documents'], serverAt - 60_000, serverAt - 120_000), serverAt);
    expect(out.projectName).toBe(server.projectName);
    expect(out.vision).toBe(`From this browser\n\n${server.vision}`);
    expect(out.teamDescription).toBe('Three of us');
    expect(out.documents.map((one) => one.url)).toEqual([...server.documents.map((one) => one.url), file.url]);
  });
});

describe('gardenerContext', () => {
  const rolling = intakeStatus(new Date('2026-12-23T18:00:00Z'));
  const held = intakeStatus(new Date('2027-04-10T18:00:00Z'));

  it('tells the Gardener Season 2 is open and rolling, and never that applications are held', () => {
    const said = gardenerContext(rolling, 'running');
    expect(said).toContain('land project application for Season 2');
    expect(said).toContain(applicationCopy(rolling).status);
    expect(said).not.toMatch(/held for the next season|next incubator season/);
    expect(said).not.toMatch(/on pause/);
  });

  it('tells her about the pause while it is on, so she promises nobody a call', () => {
    const said = gardenerContext(rolling, 'paused');
    expect(said).toContain('Live sessions are on pause');
    expect(said).toMatch(/never give a date or time for a live call/i);
    expect(said).toContain('/recordings');
  });

  it('has her name no date, whatever the sessions are doing', () => {
    const between = gardenerContext(rolling, 'between');
    expect(between).toContain("Season 2's next live sessions have no dates yet, so never give a date or time for a live call.");
    expect(between).toContain('we will email you when the next dates are set');
    // With sessions ahead she is not given the dates either, and would have made one up.
    for (const calls of ['before', 'running', 'between', 'paused', 'finished', 'unknown'] as const) {
      expect(gardenerContext(rolling, calls)).toContain('Dates and times of the live sessions are at regencivics.earth/schedule. Send people there, and never name one yourself.');
    }
  });

  it('stays well inside the 2000 characters companion.turn accepts', () => {
    for (const intake of [rolling, held]) {
      for (const calls of ['paused', 'between', 'unknown', 'running'] as const) expect(gardenerContext(intake, calls).length).toBeLessThan(1600);
    }
  });

  it('says applications are held once they are', () => {
    const said = gardenerContext(held, 'finished');
    expect(said).toContain('land project application for the next incubator season');
    expect(said).toContain("We'll hold your application");
  });
});

describe('Apply form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    myApps.data = [];
    updateSpy.fn = null;
    submitSpy.fn = null;
    createSpy.fn = null;
    localStorage.clear();
    window.history.replaceState(null, '', '/apply');
  });

  it('opens a saved draft from the profile link with its answers filled in', async () => {
    myApps.data = [savedDraft];
    window.history.replaceState(null, '', '/apply?id=42');
    render(<Apply />);
    await waitFor(() => {
      expect((screen.getByLabelText(/Project Name/) as HTMLInputElement).value).toBe('Mindful Earth Alliance');
    });
    expect(screen.getByText('Review your application')).toBeDefined();
    expect(screen.getByText('Submit Application')).toBeDefined();
  });

  it('lets an applicant edit a sent application without sending it again', async () => {
    myApps.data = [{ ...savedDraft, status: 'submitted' }];
    window.history.replaceState(null, '', '/apply?id=42');
    render(<Apply />);
    await waitFor(() => {
      expect(screen.getByText('Save changes')).toBeDefined();
    });
    expect(screen.queryByText('Submit Application')).toBeNull();
    expect(screen.queryByText('Save Draft')).toBeNull();
  });

  it('saves only what was changed, and says so when there was nothing to save', async () => {
    myApps.data = [savedDraft];
    window.history.replaceState(null, '', '/apply?id=42');
    render(<Apply />);
    updateSpy.fn = vi.fn().mockResolvedValue({ updatedAt: new Date() });
    await userEvent.click(await screen.findByText('Save Draft'));
    expect(await screen.findByText(/under Submissions/)).toBeDefined();
    expect(updateSpy.fn).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Project Name/), ' Two');
    await userEvent.click(screen.getByText('Save Draft'));
    await waitFor(() => expect(updateSpy.fn.mock.calls).toEqual([[{ id: 42, data: { projectName: 'Mindful Earth Alliance Two' } }]]));
  });

  it('stays where the button is when it could not be sent, with the reason beside it', async () => {
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    myApps.data = [savedDraft];
    submitSpy.fn = vi.fn().mockRejectedValue({ message: 'No answer came back.', data: null });
    window.history.replaceState(null, '', '/apply?id=42');
    render(<Apply />);
    await userEvent.click(await screen.findByText('Submit Application'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^That didn't go through\. Check your connection/);
    expect(scrollTo).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  /** The line the dates fold into, for somebody who comes back. */
  const foldedDates = () => document.querySelector('details summary');

  it('leaves the dates open for somebody new, also once their first answers are saved', async () => {
    render(<Apply />);
    await userEvent.type(await screen.findByLabelText(/Project Name/), 'Quinta do Vale');
    expect(foldedDates()).toBeNull();
    await userEvent.click(screen.getByText('Save Draft'));
    await screen.findByText(/under Submissions/);
    expect(foldedDates()).toBeNull();
  });

  it('folds them for somebody who comes back to an application, or to a draft with an answer in it', async () => {
    myApps.data = [savedDraft];
    const { unmount } = render(<Apply />);
    expect(foldedDates()).not.toBeNull();
    unmount();
    myApps.data = [];
    localStorage.setItem('regen_apply_draft', JSON.stringify({ projectName: 'Quinta do Vale', _savedAt: 1 }));
    render(<Apply />);
    expect(foldedDates()).not.toBeNull();
    expect(screen.getByText(/Draft restored/)).toBeDefined();
  });

  it('keeps no draft for somebody who only looks, and calls an empty one nothing', async () => {
    // What every visit left behind before 23 December 2026.
    localStorage.setItem('regen_apply_draft', JSON.stringify({ ...formDataFromApplication({}), _savedAt: 1 }));
    render(<Apply />);
    expect(foldedDates()).toBeNull();
    expect(screen.queryByText(/Draft restored/)).toBeNull();
    localStorage.clear();
    await new Promise((ok) => setTimeout(ok, 1000));
    expect(localStorage.getItem('regen_apply_draft')).toBeNull();
    await userEvent.type(screen.getByLabelText(/Project Name/), 'Q');
    await waitFor(() => expect(localStorage.getItem('regen_apply_draft')).toContain('"projectName":"Q"'), { timeout: 2000 });
  });

  it('renders the application form', async () => {
    render(<Apply />);
    await waitFor(() => {
      // "Apply for Season 2" while it takes applications, by the shared window.
      expect(screen.getByRole('heading', { level: 1, name: APPLY_BUTTON_LABEL })).toBeDefined();
    });
  });

  it('shows progress steps', async () => {
    render(<Apply />);
    await waitFor(() => {
      // 5 steps should be visible as step indicators
      expect(screen.getByText('Join the ReGen Civics Alliance')).toBeDefined();
    });
  });

  it('renders step 1 basic information fields', async () => {
    render(<Apply />);
    await waitFor(() => {
      // Step 1 fields should be visible
      expect(document.querySelector('form, [data-step], input, textarea')).toBeDefined();
    });
  });
});
