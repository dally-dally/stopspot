import { useLayoutEffect, useRef, type ComponentProps } from "react";
import type { useStopDetails } from "../hooks/useStopDetails";
import LineDetail from "./LineDetail";
import StopDetail from "./StopDetail";

type Details = ReturnType<typeof useStopDetails>;
type Props = Omit<ComponentProps<typeof StopDetail>, keyof Details | "onOpenLine"> & Details;

/** The selected stop, or on top of it the line of one of its departures. */
export default function DetailView({ line, openLine, closeLine, ...props }: Props) {
  const lineRef = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = !!line;

  // Carry focus and scroll position over to the line and back to the departure
  useLayoutEffect(() => {
    const scroller = rootRef.current?.closest("[data-scroll]");
    if (open) {
      if (scroller) scroller.scrollTop = 0;
      lineRef.current?.focus({ preventScroll: true });
    } else if (opener.current) {
      if (scroller) scroller.scrollTop = listScroll.current;
      if (opener.current.isConnected) opener.current.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [open]);

  return (
    <div
      ref={rootRef}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          closeLine();
        }
      }}
    >
      {line && (
        <div ref={lineRef} tabIndex={-1} className="outline-none">
          <LineDetail key={line.departure.trip?.id} view={line} onClose={closeLine} />
        </div>
      )}
      {/* Stays mounted, so that the departures are there right away on the way back */}
      <div hidden={open}>
        <StopDetail
          {...props}
          onOpenLine={(departure) => {
            opener.current = document.activeElement as HTMLElement | null;
            listScroll.current = rootRef.current?.closest("[data-scroll]")?.scrollTop ?? 0;
            openLine(departure);
          }}
        />
      </div>
    </div>
  );
}
