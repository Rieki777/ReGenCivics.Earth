import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthDialog } from './AuthDialog';

// Mock the const module to avoid import issues
vi.mock('@/const', () => ({
  getGoogleLoginUrl: () => '/api/auth/google',
  getLoginUrl: () => '/login',
}));

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('AuthDialog', () => {
  const mockOnLogin = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({}),
    });
  });

  it('renders when open is true', () => {
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    expect(screen.getByText('Sign in to continue')).toBeDefined();
  });

  it('does not render dialog content when open is false', () => {
    render(<AuthDialog open={false} onLogin={mockOnLogin} />);
    expect(screen.queryByText('Sign in to continue')).toBeNull();
  });

  it('seeds the email field from defaultEmail', () => {
    render(<AuthDialog open={true} onLogin={mockOnLogin} defaultEmail="sam@example.com" />);
    const emailInput = screen.getByPlaceholderText('you@example.com') as HTMLInputElement;
    expect(emailInput.value).toBe('sam@example.com');
  });

  it('shows email input', () => {
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    const emailInput = screen.getByPlaceholderText('you@example.com');
    expect(emailInput).toBeDefined();
  });

  it('email input accepts text', async () => {
    const user = userEvent.setup();
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    const emailInput = screen.getByPlaceholderText('you@example.com');
    await user.type(emailInput, 'test@example.com');
    expect((emailInput as HTMLInputElement).value).toBe('test@example.com');
  });

  it('shows validation error for invalid email', async () => {
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    const emailInput = screen.getByPlaceholderText('you@example.com');
    // Use fireEvent to bypass HTML5 constraint validation in jsdom
    fireEvent.change(emailInput, { target: { value: 'notanemail' } });
    const form = emailInput.closest('form')!;
    fireEvent.submit(form);
    await waitFor(() => {
      expect(screen.getByText('Please enter a valid email address.')).toBeDefined();
    });
  });

  it('shows success state after valid form submission', async () => {
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    const emailInput = screen.getByPlaceholderText('you@example.com');
    fireEvent.change(emailInput, { target: { value: 'user@example.com' } });
    const form = emailInput.closest('form')!;
    fireEvent.submit(form);
    await waitFor(() => {
      expect(screen.getByText('Check your email!')).toBeDefined();
    });
  });

  it('shows error state on fetch failure', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'Too many requests' }),
    });
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    const emailInput = screen.getByPlaceholderText('you@example.com');
    fireEvent.change(emailInput, { target: { value: 'user@example.com' } });
    const form = emailInput.closest('form')!;
    fireEvent.submit(form);
    await waitFor(() => {
      expect(screen.getByText('Too many requests')).toBeDefined();
    });
  });

  it('sends the returnTo it was handed with the email request', async () => {
    render(<AuthDialog open={true} onLogin={mockOnLogin} returnTo="/project/hill-farm#your-contributions" />);
    const emailInput = screen.getByPlaceholderText('you@example.com');
    fireEvent.change(emailInput, { target: { value: 'user@example.com' } });
    fireEvent.submit(emailInput.closest('form')!);
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/auth/email/request');
    expect(JSON.parse(init.body)).toEqual({
      email: 'user@example.com',
      returnTo: '/project/hill-farm#your-contributions',
    });
  });

  it('sends the current page, hash included, when no returnTo is given', async () => {
    window.history.pushState({}, '', '/project/hill-farm?campaign=3#needs');
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    const emailInput = screen.getByPlaceholderText('you@example.com');
    fireEvent.change(emailInput, { target: { value: 'user@example.com' } });
    fireEvent.submit(emailInput.closest('form')!);
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).returnTo).toBe('/project/hill-farm?campaign=3#needs');
    window.history.pushState({}, '', '/');
  });

  it('leaves a secret in the page URL out of the email request', async () => {
    window.history.pushState({}, '', '/campaign-updates/unsubscribe?token=secret123#top');
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    const emailInput = screen.getByPlaceholderText('you@example.com');
    fireEvent.change(emailInput, { target: { value: 'user@example.com' } });
    fireEvent.submit(emailInput.closest('form')!);
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    const body = mockFetch.mock.calls[0][1].body as string;
    expect(body).not.toContain('secret123');
    expect(JSON.parse(body).returnTo).toBe('/campaign-updates/unsubscribe#top');
    window.history.pushState({}, '', '/');
  });

  it('puts focus on a notice when it opens, and leaves it alone without one', async () => {
    const { unmount } = render(<AuthDialog open={true} onLogin={mockOnLogin} notice="That sign-in ran out of time." />);
    await waitFor(() => expect(screen.getByText('That sign-in ran out of time.')).toHaveFocus());
    unmount();
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    await waitFor(() => expect(screen.getByPlaceholderText('you@example.com')).toHaveFocus());
  });

  it('is described by a notice first and the quiet line second, and by the line alone without one', async () => {
    const { rerender } = render(
      <AuthDialog open={true} onLogin={mockOnLogin} title="Sign in" notice="That sign-in ran out of time." description="We've kept your place." />,
    );
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription("That sign-in ran out of time. We've kept your place.");
    rerender(<AuthDialog open={true} onLogin={mockOnLogin} title="Sign in" />);
    expect(screen.getByRole('dialog')).toHaveAccessibleDescription('Sign in to continue');
  });

  const send = (email: string) => {
    const emailInput = screen.getByPlaceholderText('you@example.com');
    fireEvent.change(emailInput, { target: { value: email } });
    fireEvent.submit(emailInput.closest('form')!);
  };

  it('tells the page which address the link went to, and only once it has gone', async () => {
    const onEmailSent = vi.fn();
    render(<AuthDialog open={true} onLogin={mockOnLogin} onEmailSent={onEmailSent} />);
    mockFetch.mockResolvedValueOnce({ ok: false, status: 500, headers: new Headers(), json: async () => ({}) });
    send('sam@example.com');
    await screen.findByRole('alert');
    expect(onEmailSent).not.toHaveBeenCalled();
    send('sam@example.com');
    const news = await screen.findByRole('status');
    expect(news).toHaveTextContent('sam@example.com');
    expect(news).toHaveTextContent(/spam/);
    expect(onEmailSent.mock.calls).toEqual([['sam@example.com']]);
  });

  it('lets them put a mistyped address right without closing it', async () => {
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    send('sam@exmaple.com');
    await userEvent.click(await screen.findByRole('button', { name: 'Use another email' }));
    const emailInput = screen.getByPlaceholderText('you@example.com');
    expect(emailInput).toHaveFocus();
    expect(emailInput).toHaveValue('sam@exmaple.com');
  });

  describe('closed while a link is being sent', () => {
    /** The dialog as the site menu has it: a button opens it, and no page listens. */
    function Menu({ onEmailSent }: { onEmailSent?: (email: string) => void }) {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Sign In</button>
          <AuthDialog open={open} onOpenChange={setOpen} onLogin={mockOnLogin} onEmailSent={onEmailSent} />
        </>
      );
    }
    const openDialog = () => userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    const closeDialog = async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Close' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    };
    /** The next request stays out until the test answers it. */
    function held() {
      let answer!: (reply: unknown) => void;
      mockFetch.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
      return (reply: unknown) => act(async () => { answer(reply); });
    }
    const sent = { ok: true, json: async () => ({}) };
    const refused = { ok: false, status: 429, headers: new Headers({ 'Retry-After': '34' }), json: async () => ({ error: 'Too many requests, please try again later' }) };

    /** The form as someone finds it who hasn't asked for anything yet. */
    function expectFreshForm() {
      expect(screen.queryByText('Check your email!')).toBeNull();
      expect(screen.queryByText(/on its way/)).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByPlaceholderText('you@example.com')).toHaveValue('');
      expect(screen.getByRole('button', { name: 'Send login link' })).toBeEnabled();
    }

    it.each([
      ['the link went', sent, [['sam@example.com']]],
      ['it was refused', refused, []],
    ])('opens on an empty form afterwards: %s', async (_what, reply, told) => {
      const onEmailSent = vi.fn();
      render(<Menu onEmailSent={onEmailSent} />);
      const answer = held();
      await openDialog();
      send('sam@example.com');
      await closeDialog();
      await answer(reply);
      expect(onEmailSent.mock.calls).toEqual(told);
      await openDialog();
      expectFreshForm();
    });

    it('from the site menu, where no page listens, it does the same', async () => {
      render(<Menu />);
      const answer = held();
      await openDialog();
      send('sam@example.com');
      await closeDialog();
      await answer(sent);
      await openDialog();
      expectFreshForm();
    });

    it('opened again before the answer: the form is ready at once, and the answer leaves it alone', async () => {
      render(<Menu />);
      const answerFirst = held();
      await openDialog();
      send('sam@example.com');
      await closeDialog();
      await openDialog();
      expectFreshForm();

      const answerSecond = held();
      send('ben@example.com');
      await answerFirst(refused);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.getByRole('button', { name: 'Sending...' })).toBeDisabled();
      await answerSecond(sent);
      expect(screen.getByRole('status')).toHaveTextContent('on its way to ben@example.com.');
    });
  });

  it('names the address the link went to, whatever the field says by then', async () => {
    let answer!: (reply: unknown) => void;
    mockFetch.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    send('sam@example.com');
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), { target: { value: 'sam@example.co' } });
    await act(async () => answer({ ok: true, json: async () => ({}) }));
    expect(screen.getByRole('status')).toHaveTextContent('on its way to sam@example.com.');
  });

  describe('when a lot of links were asked for from one connection', () => {
    const busy = { ok: false, status: 429, headers: new Headers({ 'Retry-After': '34' }), json: async () => ({ error: 'Too many requests, please try again later' }) };

    it('says how long to wait, and offers Google', async () => {
      mockFetch.mockResolvedValue(busy);
      render(<AuthDialog open={true} onLogin={mockOnLogin} />);
      send('sam@example.com');
      const said = await screen.findByRole('alert');
      expect(said).toHaveTextContent('Please wait about 40 seconds and try again, or use Google now.');
      expect(said).not.toHaveTextContent('Too many requests');
    });

    it("doesn't offer Google inside an app that blocks it", async () => {
      mockFetch.mockResolvedValue(busy);
      const agent = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) Instagram 300.0');
      try {
        render(<AuthDialog open={true} onLogin={mockOnLogin} />);
        send('sam@example.com');
        const said = await screen.findByRole('alert');
        expect(said).toHaveTextContent('Please wait about 40 seconds and try again.');
        expect(said).not.toHaveTextContent('Google');
      } finally {
        agent.mockRestore();
      }
    });
  });

  it('reads out what stopped the email link', async () => {
    mockFetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'Try again in about 7 minutes.' }) });
    render(<AuthDialog open={true} onLogin={mockOnLogin} />);
    const emailInput = screen.getByPlaceholderText('you@example.com');
    fireEvent.change(emailInput, { target: { value: 'user@example.com' } });
    fireEvent.submit(emailInput.closest('form')!);
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in about 7 minutes.');
    // And again on the way back to the field it is about.
    expect(emailInput).toHaveAccessibleDescription('Try again in about 7 minutes.');
  });

  it('shows custom title when provided', () => {
    render(<AuthDialog open={true} onLogin={mockOnLogin} title="Join the Community" />);
    expect(screen.getByText('Join the Community')).toBeDefined();
  });
});
