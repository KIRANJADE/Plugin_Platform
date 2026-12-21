import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../shared/api/http';
import { adminUser, fakeSession, renderApp } from '../../test/render';
import { useAuthStore } from './authStore';
import { LoginPage } from './LoginPage';

function Where(): React.JSX.Element {
  return <p>at {useLocation().pathname}</p>;
}

function page(
  route = '/login',
  state?: unknown,
  options?: Parameters<typeof renderApp>[2],
): ReturnType<typeof renderApp> {
  return renderApp(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="*" element={<Where />} />
    </Routes>,
    state === undefined ? route : { pathname: route, state },
    { signedIn: false, ...options },
  );
}

const fill = async (username: string, password: string): Promise<void> => {
  if (username) await userEvent.type(screen.getByLabelText('Username'), username);
  if (password) await userEvent.type(screen.getByLabelText('Password'), password);
};

describe('login page', () => {
  it('shows the heading and only username, password, remember me and Sign in', () => {
    page();
    expect(screen.getByRole('heading', { name: 'Plugin Platform' })).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Remember me')).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    for (const gone of [/forgot/i, /sign up/i, /google/i, /apple/i, /^or$/i]) {
      expect(screen.queryByText(gone)).not.toBeInTheDocument();
    }
  });

  it('shows Admin and Admin@1234 as the placeholders', () => {
    page();
    expect(screen.getByLabelText('Username')).toHaveAttribute('placeholder', 'Admin');
    expect(screen.getByLabelText('Password')).toHaveAttribute('placeholder', 'Admin@1234');
    expect(screen.getByLabelText('Username')).toHaveValue('');
    expect(screen.getByLabelText('Password')).toHaveValue('');
  });

  it('asks for both fields when submitted empty and sends nothing', async () => {
    const login = vi.fn();
    page('/login', undefined, { session: fakeSession({ login }) });
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your username')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toHaveAttribute('aria-invalid', 'true');
    expect(login).not.toHaveBeenCalled();
  });

  it('checks the length of the username and password', async () => {
    const login = vi.fn();
    page('/login', undefined, { session: fakeSession({ login }) });
    await fill('ab', 'short');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Username must be at least 3 characters')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('treats a username of only spaces as empty', async () => {
    page();
    await fill('   ', 'Admin@1234');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your username')).toBeInTheDocument();
  });

  it('removes the error message once the value is fixed', async () => {
    page();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByText('Enter your username');
    await userEvent.type(screen.getByLabelText('Username'), 'Admin');
    await waitFor(() => expect(screen.queryByText('Enter your username')).not.toBeInTheDocument());
  });

  it('signs in with a trimmed username, then goes to the dashboard', async () => {
    const login = vi.fn(async () => {
      useAuthStore.setState({ status: 'signedIn', user: adminUser, accessToken: 't' });
    });
    page('/login', undefined, { session: fakeSession({ login }) });
    await fill('  Admin ', 'Admin@1234');
    await userEvent.click(screen.getByLabelText('Remember me'));
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() =>
      expect(login).toHaveBeenCalledWith({ username: 'Admin', password: 'Admin@1234', remember: true }),
    );
    expect(await screen.findByText('at /')).toBeInTheDocument();
  });

  it('shows the same message for a wrong password and keeps the user on the form', async () => {
    const login = vi.fn().mockRejectedValue(new ApiError('UNAUTHORIZED', 'Invalid username or password', 401));
    page('/login', undefined, { session: fakeSession({ login }) });
    await fill('Admin', 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password.');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  });

  it.each([
    [new ApiError('RATE_LIMITED', 'Too many requests', 429), 'Too many attempts'],
    [
      new ApiError('NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.', 0),
      'Cannot reach the server',
    ],
    [new ApiError('INTERNAL_ERROR', 'boom', 500), 'Could not sign in'],
    [new Error('weird'), 'Could not sign in'],
  ])('shows a readable message for %#', async (error, text) => {
    page('/login', undefined, { session: fakeSession({ login: vi.fn().mockRejectedValue(error) }) });
    await fill('Admin', 'Admin@1234');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('disables the button and says "Signing in" while waiting, so it cannot be sent twice', async () => {
    let finish: () => void = () => undefined;
    const login = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    page('/login', undefined, { session: fakeSession({ login }) });
    await fill('Admin', 'Admin@1234');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    const busy = await screen.findByRole('button', { name: 'Signing in…' });
    expect(busy).toBeDisabled();
    await userEvent.click(busy);
    expect(login).toHaveBeenCalledTimes(1);
    finish();
  });

  it('shows and hides the password', async () => {
    page();
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  });

  it('goes back to the page the user first asked for', async () => {
    const login = vi.fn(async () => {
      useAuthStore.setState({ status: 'signedIn', user: adminUser, accessToken: 't' });
    });
    page('/login', { from: '/plugin/notes' }, { session: fakeSession({ login }) });
    await fill('Admin', 'Admin@1234');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('at /plugin/notes')).toBeInTheDocument();
  });

  it.each(['//evil.example', 'https://evil.example', '/login'])('ignores an unsafe return path %s', async (from) => {
    const login = vi.fn(async () => {
      useAuthStore.setState({ status: 'signedIn', user: adminUser, accessToken: 't' });
    });
    page('/login', { from }, { session: fakeSession({ login }) });
    await fill('Admin', 'Admin@1234');
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('at /')).toBeInTheDocument();
  });

  it('skips the form when the user is already signed in', async () => {
    page('/login', undefined, { signedIn: true });
    expect(await screen.findByText('at /')).toBeInTheDocument();
    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();
  });
});
