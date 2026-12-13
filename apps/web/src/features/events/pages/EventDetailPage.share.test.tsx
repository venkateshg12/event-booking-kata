import { act, screen, waitFor, within } from '@testing-library/react';
import { delay } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { makeEvent } from '@/test/factories/event';
import { fakeEventApi } from '@/test/fakeEventApi';
import { renderApp } from '@/test/renderApp';

// X3 on the event page: Share the link, and Add to calendar.
const rock = makeEvent({ startsAt: '2099-03-06T13:00:00.000Z' });
const link = () => `${window.location.origin}/events/evt-1`;

// A phone's share sheet. jsdom, like most desktop browsers, has none.
const shareSheet = (result: () => Promise<void> = async () => {}) => {
  const share = vi.fn(result);
  Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  return share;
};

afterEach(() => {
  Reflect.deleteProperty(navigator, 'share');
  vi.useRealTimers();
});

const openEvent = async (event = rock, route = '/events/evt-1') => {
  fakeEventApi(event);
  const result = renderApp({ route });
  await screen.findByRole('heading', { level: 1, name: event.name });
  return result;
};
const shareButton = () => screen.getByRole('button', { name: 'Share' });
const calendarButton = () => screen.queryByRole('button', { name: 'Add to calendar' });

describe('Share', () => {
  it("copies the event's link where there is no share sheet", async () => {
    const { user } = await openEvent();

    await user.click(shareButton());

    expect(await screen.findByText('Link copied')).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe(link());
  });

  it("copies the event's own link, without what else is in the address", async () => {
    const { user } = await openEvent(rock, '/events/evt-1?book=1&utm=x');

    await user.click(shareButton());

    await screen.findByText('Link copied');
    expect(await navigator.clipboard.readText()).toBe(link());
  });

  it("opens the device's share sheet where there is one", async () => {
    const share = shareSheet();
    const { user } = await openEvent();

    await user.click(shareButton());

    expect(share).toHaveBeenCalledWith({ title: 'Rock Night', url: link() });
    expect(screen.queryByText('Link copied')).not.toBeInTheDocument();
  });

  it('does nothing more when the share sheet is closed', async () => {
    const share = shareSheet(async () => {
      throw new DOMException('closed', 'AbortError');
    });
    const { user } = await openEvent();
    // Watched, not read: user-event keeps one clipboard for the whole file.
    const copy = vi.spyOn(navigator.clipboard, 'writeText');

    await user.click(shareButton());
    await act(() => delay(50));

    expect(share).toHaveBeenCalled();
    expect(copy).not.toHaveBeenCalled();
    expect(screen.queryByText('Link copied')).not.toBeInTheDocument();
  });

  it('copies the link when the share sheet cannot be opened', async () => {
    shareSheet(async () => {
      throw new DOMException('not allowed', 'NotAllowedError');
    });
    const { user } = await openEvent();

    await user.click(shareButton());

    expect(await screen.findByText('Link copied')).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe(link());
  });

  it('shows the link to copy by hand when the browser refuses to copy', async () => {
    const { user } = await openEvent();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('refused'));

    await user.click(shareButton());

    const popup = await screen.findByRole('dialog', { name: "Couldn't copy the link" });
    expect(within(popup).getByText(link(), { exact: false })).toBeVisible();
  });

  it('is offered for a started or sold-out event too', async () => {
    await openEvent(makeEvent({ startsAt: '2020-01-10T13:00:00.000Z', seatsAvailable: 0 }));

    expect(shareButton()).toBeEnabled();
  });
});

describe('Add to calendar', () => {
  it('offers Google Calendar and an .ics file for Apple and Outlook', async () => {
    const { user } = await openEvent();

    await user.click(screen.getByRole('button', { name: 'Add to calendar' }));

    const google = await screen.findByRole('menuitem', { name: 'Google Calendar' });
    const googleUrl = new URL(google.getAttribute('href')!);
    expect(googleUrl.searchParams.get('text')).toBe('Rock Night');
    expect(googleUrl.searchParams.get('details')).toContain(link());
    expect(google).toHaveAttribute('target', '_blank');
    expect(google.getAttribute('rel')).toMatch(/noopener|noreferrer/);

    const file = screen.getByRole('menuitem', { name: 'Download .ics' });
    expect(file).toHaveAttribute('download', 'rock-night.ics');
    const [type, ...content] = file.getAttribute('href')!.split(',');
    expect(type).toMatch(/^data:text\/calendar/);
    const ics = decodeURIComponent(content.join(','));
    expect(ics).toContain('SUMMARY:Rock Night\r\n');
    expect(ics).toContain('DTSTART:20990306T130000Z\r\n');
    expect(ics).toContain(`URL:${link()}\r\n`);
  });

  it('is offered for a sold-out event, which may be one they booked', async () => {
    await openEvent(makeEvent({ startsAt: rock.startsAt, seatsAvailable: 0 }));

    expect(calendarButton()).toBeInTheDocument();
  });

  it('is not offered for an event that has started', async () => {
    await openEvent(makeEvent({ startsAt: '2020-01-10T13:00:00.000Z' }));

    expect(calendarButton()).not.toBeInTheDocument();
  });

  it('goes when the event starts while the page is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2099-03-06T12:59:30.000Z'));
    await openEvent();
    expect(calendarButton()).toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(31_000));

    await waitFor(() => expect(calendarButton()).not.toBeInTheDocument());
    expect(shareButton()).toBeInTheDocument();
  });
});
