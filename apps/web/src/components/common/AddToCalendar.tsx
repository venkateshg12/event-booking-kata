import { CalendarPlus } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { googleCalendarUrl, icsFile, icsFileName, type CalendarEntry } from '@/utils/calendar/ics';

type Props = {
  event: Omit<CalendarEntry, 'url'>;
  url: string; // the event's page, put into the entry
  // Where several events are listed, the button's name says which one.
  nameTheEvent?: boolean;
};

// Inside the menu, so the file is only made when the menu is opened.
function CalendarLinks({ entry }: { entry: CalendarEntry }) {
  const [now] = useState(() => new Date());
  const file = `data:text/calendar;charset=utf-8,${encodeURIComponent(icsFile(entry, now))}`;

  return (
    <>
      <DropdownMenuItem asChild>
        <a href={googleCalendarUrl(entry)} target="_blank" rel="noopener noreferrer">
          Google Calendar
        </a>
      </DropdownMenuItem>
      <DropdownMenuItem asChild>
        <a href={file} download={icsFileName(entry.name)}>
          Download .ics
        </a>
      </DropdownMenuItem>
    </>
  );
}

// X3: add an event to Google Calendar, or to Apple's and Outlook's with a file.
export function AddToCalendar({ event, url, nameTheEvent = false }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          // The visible words start the name (WCAG label in name).
          aria-label={nameTheEvent ? `Add to calendar: ${event.name}` : undefined}
        >
          <CalendarPlus aria-hidden />
          Add to calendar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        <CalendarLinks entry={{ ...event, url }} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
