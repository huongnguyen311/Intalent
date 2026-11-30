import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildSeed } from '../../data/seed';
import { AppRoutes } from '../../routes';
import { useStore } from '../../store/store';

vi.mock('../../components/Toast', () => ({ toast: vi.fn(), Toaster: () => null }));

function Loc() {
  const l = useLocation();
  return <div data-testid="loc">{l.pathname + l.search}</div>;
}
const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AppRoutes />
      <Loc />
    </MemoryRouter>,
  );

beforeEach(() => {
  window.history.pushState({}, '', '/');
  useStore.setState({ ...buildSeed(), notes: [] });
  useStore.getState().addNote({ name: 'Lan Pham', contact: 'lan@example.com', text: 'Met at a meetup' }, 'u-admin');
});

describe('Contact notes and the Add candidate menu', () => {
  it('/notes shows the Contact notes page in the app', () => {
    renderAt('/notes');
    expect(screen.getByTestId('loc')).toHaveTextContent(/^\/notes$/);
    expect(screen.getByText('Lan Pham')).toBeInTheDocument();
    expect(screen.getAllByText('Contact notes').length).toBeGreaterThan(0);
  });

  it('Add candidate offers Upload CV, Enter manually and Contact note', () => {
    renderAt('/candidates');
    fireEvent.click(screen.getByRole('button', { name: /Add Candidate/ }));
    const menu = screen.getByRole('menu');
    expect(within(menu).getByRole('menuitem', { name: /Upload CV/ })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: /Enter manually/ })).toBeInTheDocument();
    expect(within(menu).getByRole('menuitem', { name: /Contact note/ })).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole('menuitem', { name: /Upload CV/ }));
    expect(screen.getByTestId('loc')).toHaveTextContent(/^\/upload$/);
  });

  it('Enter manually opens the pool form without a CV', () => {
    renderAt('/candidates');
    fireEvent.click(screen.getByRole('button', { name: /Add Candidate/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Enter manually/ }));
    expect(screen.getByLabelText('Full name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add candidate' })).toBeInTheDocument();
  });

  it('Contact note opens the note form and saves a note without adding to the pool', () => {
    const before = useStore.getState().candidates.length;
    renderAt('/candidates');
    fireEvent.click(screen.getByRole('button', { name: /Add Candidate/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Contact note/ }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Minh Do' } });
    fireEvent.change(screen.getByLabelText('Contact (email or phone)'), { target: { value: 'minh@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(useStore.getState().notes.some((n) => n.name === 'Minh Do')).toBe(true);
    expect(useStore.getState().candidates).toHaveLength(before);
  });

  it('fixture mode keeps the notes page at /notes', () => {
    window.history.pushState({}, '', '/?fixture=mockup');
    renderAt('/notes');
    expect(screen.getByTestId('loc')).toHaveTextContent('/notes');
    expect(screen.getByText('Lan Pham')).toBeInTheDocument();
  });
});
