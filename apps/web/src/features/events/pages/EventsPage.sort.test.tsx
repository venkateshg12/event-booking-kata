import { screen, waitFor } from '@testing-library/react';
import { http } from 'msw';
import { describe, expect, it } from 'vitest';

import { pageReply } from '@/test/envelope';
import { makeEvent } from '@/test/factories/event';
import { renderApp } from '@/test/renderApp';
import { server } from '@/test/server';

type Sent = { path: string; params: Record<string, string> };

// Answers both list endpoints and records what was asked.
function fakeLists(meta: { totalPages?: number; total?: number; empty?: boolean } = {}) {
  const sent: Sent[] = [];
  const handle = ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    const params = Object.fromEntries(url.searchParams);
    sent.push({ path: url.pathname, params });
    const { empty, ...pages } = meta;
    return pageReply(empty ? [] : [makeEvent()], { page: Number(params.page), ...pages });
  };
  server.use(http.get('/api/events', handle), http.get('/api/events/search', handle));
  return sent;
}

const open = async (route = '/events') => {
  const result = renderApp({ route });
  await screen.findByRole('heading', { level: 1, name: 'Upcoming events' });
  return result;
};

const sortBox = () => screen.getByRole('combobox', { name: 'Sort by' });
const shown = () => screen.findByRole('article', { name: 'Rock Night' });
const request = (path: string, params: Record<string, string>) => ({ path, params });

describe('EventsPage: sorting (E14)', () => {
  it('offers Soonest, Price up, Price down and Name, with Soonest chosen', async () => {
    const sent = fakeLists();
    await open();
    await shown();

    expect([...sortBox().querySelectorAll('option')].map((option) => option.textContent)).toEqual([
      'Soonest',
      'Price ↑',
      'Price ↓',
      'Name',
    ]);
    expect(sortBox()).toHaveDisplayValue('Soonest');
    expect(sent[0]).toEqual(request('/api/events', { page: '1' }));
  });

  it('writes the choice to the URL and asks for that order; Soonest takes it out', async () => {
    const sent = fakeLists();
    const { user, url } = await open();
    await shown();

    await user.selectOptions(sortBox(), 'Name');

    expect(url()).toBe('/events?sort=name');
    await waitFor(() =>
      expect(sent).toContainEqual(request('/api/events', { sort: 'name', page: '1' })),
    );

    await user.selectOptions(sortBox(), 'Soonest');

    expect(url()).toBe('/events');
  });

  it.each([
    ['Price ↑', 'price-asc'],
    ['Price ↓', 'price-desc'],
  ])('%s asks for sort=%s', async (label, sort) => {
    const sent = fakeLists();
    const { user, url } = await open();
    await shown();

    await user.selectOptions(sortBox(), label);

    expect(url()).toBe(`/events?sort=${sort}`);
    await waitFor(() => expect(sent).toContainEqual(request('/api/events', { sort, page: '1' })));
  });

  it('goes back to page 1 when the sort changes', async () => {
    fakeLists({ totalPages: 3, total: 30 });
    const { user, url } = await open('/events?category=concert&page=2');
    await shown();

    await user.selectOptions(sortBox(), 'Price ↓');

    expect(url()).toBe('/events?category=concert&sort=price-desc');
  });

  it('keeps the sort on the links to other pages', async () => {
    fakeLists({ totalPages: 3, total: 30 });
    await open('/events?sort=name');
    await shown();

    expect(screen.getByRole('link', { name: /next/i })).toHaveAttribute(
      'href',
      '/events?sort=name&page=2',
    );
  });

  it('a shared link shows the same order, with the filters', async () => {
    const sent = fakeLists();
    await open('/events?category=concert&sort=price-desc');
    await shown();

    expect(sortBox()).toHaveDisplayValue('Price ↓');
    expect(sent[0]).toEqual(
      request('/api/events/search', { category: 'concert', sort: 'price-desc', page: '1' }),
    );
  });

  it.each(['cheapest', 'date', ''])('asks for no sort when the URL says sort=%s', async (sort) => {
    const sent = fakeLists();
    await open(`/events?sort=${sort}`);
    await shown();

    expect(sortBox()).toHaveDisplayValue('Soonest');
    expect(sent[0]).toEqual(request('/api/events', { page: '1' }));
  });

  it('is not a filter: no Clear filters, and the usual empty list', async () => {
    fakeLists({ empty: true });
    await open('/events?sort=name');

    expect(
      await screen.findByRole('heading', { name: 'No upcoming events yet.' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
  });

  it('is kept by Clear filters', async () => {
    fakeLists();
    const { user, url } = await open('/events?category=concert&sort=name');
    await shown();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(url()).toBe('/events?sort=name');
    expect(sortBox()).toHaveDisplayValue('Name');
  });

  // Phones: it folds away with the dates and prices.
  it('is inside the part that More filters shows', async () => {
    fakeLists();
    await open();
    await shown();

    const more = screen.getByRole('button', { name: 'More filters' });
    const folded = document.getElementById(more.getAttribute('aria-controls')!);
    expect(folded).toContainElement(sortBox());
  });
});
