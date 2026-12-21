import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { renderApp } from '../../test/render';
import { ProtectedRoute } from './ProtectedRoute';

const tree = (
  <Routes>
    <Route path="/login" element={<p>login page</p>} />
    <Route element={<ProtectedRoute />}>
      <Route path="/secret" element={<p>secret page</p>} />
    </Route>
  </Routes>
);

describe('ProtectedRoute', () => {
  it('shows the page to a signed-in user', () => {
    renderApp(tree, '/secret');
    expect(screen.getByText('secret page')).toBeInTheDocument();
  });

  it('sends a signed-out user to the login page and shows nothing secret', () => {
    renderApp(tree, '/secret', { signedIn: false });
    expect(screen.getByText('login page')).toBeInTheDocument();
    expect(screen.queryByText('secret page')).not.toBeInTheDocument();
  });
});
