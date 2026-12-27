import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { cn } from "../utils/cn";

export type Snap = "peek" | "half" | "full";
const ORDER: Snap[] = ["peek", "half", "full"];

/** Movement (px) after which it is decided whether to drag or to scroll. */
const SLOP = 6;
/** How far (ms) a swipe is projected into the future to pick the snap point. */
const FLING_MS = 180;
/** Resistance when dragging beyond the collapsed state. */
const RUBBER = 0.3;

interface Drag {
  startY: number;
  startX: number;
  startOffset: number;
  lastY: number;
  lastT: number;
  velocity: number;
  /** null = undecided yet, false = native scrolling */
  active: boolean | null;
  fromHeader: boolean;
}

/**
 * Non-modal bottom sheet with three snap points (like Citymapper/Apple Maps).
 *
 * Below "full", every vertical swipe – on the list too – moves the sheet; dragging beyond
 * "full" seamlessly continues scrolling the content. At "full", the content scrolls natively
 * until it reaches the top; pulling down then collapses the sheet again.
 *
 * While dragging, the position is set directly via `transform` (no rerender).
 */
export default function BottomSheet({
  snap,
  onSnapChange,
  topOffset,
  label,
  header,
  above,
  scrollRef,
  onHeightsChange,
  children,
}: {
  snap: Snap;
  onSnapChange: (snap: Snap) => void;
  /** Distance of the top edge from the top of the screen in the "full" state (px). */
  topOffset: number;
  label: string;
  /** Always visible header (even when collapsed); dragging it always moves the sheet. */
  header: ReactNode;
  /** Elements that move along above the top edge (e.g. the location button). */
  above?: ReactNode;
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Visible height per snap point (px), e.g. to keep map content clear. */
  onHeightsChange?: (heights: Record<Snap, number>) => void;
  children: ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const safeBottomRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState({ viewport: 0, header: 0, safeBottom: 0 });

  useLayoutEffect(() => {
    const measure = () =>
      setLayout({
        viewport: window.innerHeight,
        header: headerRef.current?.offsetHeight ?? 0,
        safeBottom: safeBottomRef.current?.offsetHeight ?? 0,
      });
    measure();
    const ro = new ResizeObserver(measure);
    if (headerRef.current) ro.observe(headerRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const sheetHeight = Math.max(0, layout.viewport - topOffset);
  const visible: Record<Snap, number> = {
    peek: layout.header + layout.safeBottom,
    half: Math.min(sheetHeight, Math.max(layout.header + 160, Math.round(layout.viewport * 0.5))),
    full: sheetHeight,
  };
  const offsetOf = (s: Snap) => sheetHeight - visible[s];
  const offsets = { peek: offsetOf("peek"), half: offsetOf("half"), full: 0 };

  // Current values for the event handlers, without registering them again.
  const live = useRef({ snap, offsets, onSnapChange });
  useLayoutEffect(() => {
    live.current = { snap, offsets, onSnapChange };
  });

  const currentOffset = useRef(0);
  const apply = useCallback((offset: number, animate: boolean) => {
    const el = sheetRef.current;
    if (!el) return;
    currentOffset.current = offset;
    el.classList.toggle("sheet-animate", animate);
    el.style.transform = `translate3d(0, ${offset}px, 0)`;
  }, []);

  const settle = useCallback(
    (offset: number, velocity: number) => {
      const { offsets: o, onSnapChange: change, snap: current } = live.current;
      const projected = offset + velocity * FLING_MS;
      const target = ORDER.reduce((best, s) =>
        Math.abs(o[s] - projected) < Math.abs(o[best] - projected) ? s : best,
      );
      apply(o[target], true);
      if (target !== current) change(target);
    },
    [apply],
  );

  // Resting position on state or size changes
  const firstLayout = useRef(true);
  useLayoutEffect(() => {
    if (!layout.viewport) return;
    apply(offsets[snap], !firstLayout.current);
    firstLayout.current = false;
    // offsets derive entirely from snap + layout + topOffset
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, layout, topOffset, apply]);

  const { peek, half, full } = visible;
  useLayoutEffect(() => {
    if (layout.viewport) onHeightsChange?.({ peek, half, full });
  }, [layout.viewport, peek, half, full, onHeightsChange]);

  // Touch: not passive, so that we can take over native scrolling.
  useEffect(() => {
    const el = sheetRef.current;
    const scroller = scrollRef.current;
    if (!el || !scroller) return;
    let drag: Drag | null = null;

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        drag = null;
        return;
      }
      const t = e.touches[0];
      drag = {
        startY: t.clientY,
        startX: t.clientX,
        startOffset: live.current.offsets[live.current.snap],
        lastY: t.clientY,
        lastT: e.timeStamp,
        velocity: 0,
        active: null,
        fromHeader: !!headerRef.current?.contains(e.target as Node),
      };
    };

    const onMove = (e: TouchEvent) => {
      if (!drag || drag.active === false) return;
      const t = e.touches[0];
      const dy = t.clientY - drag.startY;
      if (drag.active === null) {
        const dx = t.clientX - drag.startX;
        if (Math.abs(dy) < SLOP && Math.abs(dx) < SLOP) return;
        const vertical = Math.abs(dy) > Math.abs(dx);
        const { snap: s } = live.current;
        drag.active =
          vertical &&
          (drag.fromHeader || s !== "full" || (dy > 0 && scroller.scrollTop <= 0));
        if (!drag.active) return;
        // From here on, movement counts from the current finger position – no jump.
        drag.startY = t.clientY;
      }
      if (e.cancelable) e.preventDefault();

      const { offsets: o } = live.current;
      let next = drag.startOffset + (t.clientY - drag.startY);
      if (next < 0) {
        // Beyond "full": the content keeps scrolling (handover to the list)
        if (!drag.fromHeader) scroller.scrollTop = -next;
        next = 0;
      } else if (next > o.peek) {
        next = o.peek + (next - o.peek) * RUBBER;
      }
      const dt = Math.max(1, e.timeStamp - drag.lastT);
      drag.velocity = 0.8 * ((t.clientY - drag.lastY) / dt) + 0.2 * drag.velocity;
      drag.lastY = t.clientY;
      drag.lastT = e.timeStamp;
      apply(next, false);
    };

    const onEnd = () => {
      if (!drag) return;
      const wasActive = drag.active;
      const velocity = drag.velocity;
      drag = null;
      if (!wasActive) return;
      settle(currentOffset.current, velocity);
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [apply, settle, scrollRef]);

  // Mouse: dragging the header
  const mouse = useRef<{ y: number; offset: number; t: number; v: number; moved: boolean } | null>(
    null,
  );
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    mouse.current = { y: e.clientY, offset: offsets[snap], t: e.timeStamp, v: 0, moved: false };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const m = mouse.current;
    if (!m) return;
    const dy = e.clientY - m.y;
    if (!m.moved && Math.abs(dy) < SLOP) return;
    if (!m.moved) {
      m.moved = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    m.v = e.movementY / Math.max(1, e.timeStamp - m.t);
    m.t = e.timeStamp;
    apply(Math.min(offsets.peek, Math.max(0, m.offset + dy)), false);
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    const m = mouse.current;
    mouse.current = null;
    if (!m?.moved) return;
    settle(Math.min(offsets.peek, Math.max(0, m.offset + e.clientY - m.y)), m.v);
  };
  // A click after dragging should not toggle as well.
  const dragJustEnded = useRef(false);
  const onClickCapture = (e: ReactMouseEvent) => {
    if (dragJustEnded.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };
  const onPointerUpCapture = () => {
    dragJustEnded.current = !!mouse.current?.moved;
    if (dragJustEnded.current) setTimeout(() => (dragJustEnded.current = false), 0);
  };

  const step = (dir: 1 | -1) => {
    const i = ORDER.indexOf(snap) + dir;
    if (i >= 0 && i < ORDER.length) onSnapChange(ORDER[i]);
  };

  const onHandleKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowUp") step(1);
    else if (e.key === "ArrowDown") step(-1);
    else if (e.key === "Home") onSnapChange("full");
    else if (e.key === "End") onSnapChange("peek");
    else return;
    e.preventDefault();
  };

  const toggle = () => onSnapChange(snap === "full" ? "half" : snap === "half" ? "full" : "half");

  return (
    <div
      ref={sheetRef}
      role="region"
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-[1100] flex flex-col rounded-t-3xl bg-white shadow-[0_-8px_30px_rgba(15,23,42,0.18)] will-change-transform"
      style={{
        height: sheetHeight || "100dvh",
        // Off screen until first measured, so that nothing jumps
        transform: layout.viewport ? undefined : "translate3d(0, 100%, 0)",
      }}
      onWheel={(e) => {
        // Mouse wheel/trackpad: scrolling the list first moves the sheet all the way up.
        if (snap !== "full" && e.deltaY > 4) onSnapChange("full");
      }}
    >
      {above && (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 bottom-full transition-opacity duration-200",
            snap === "full" && "opacity-0 [&_*]:!pointer-events-none",
          )}
          aria-hidden={snap === "full" || undefined}
        >
          {above}
        </div>
      )}

      <div
        ref={headerRef}
        className="shrink-0 cursor-grab touch-none select-none active:cursor-grabbing"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUpCapture={onPointerUpCapture}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (mouse.current = null)}
        onClickCapture={onClickCapture}
      >
        <button
          type="button"
          onClick={toggle}
          onKeyDown={onHandleKey}
          aria-label={snap === "full" ? `${label} verkleinern` : `${label} vergrößern`}
          aria-expanded={snap === "full"}
          aria-keyshortcuts="ArrowUp ArrowDown"
          className="group flex h-7 w-full items-start justify-center rounded-t-3xl pt-2.5 outline-none"
        >
          <span
            aria-hidden
            className="h-1.5 w-10 rounded-full bg-slate-300 transition group-hover:bg-slate-400 group-focus-visible:bg-blue-500 group-focus-visible:ring-4 group-focus-visible:ring-blue-200"
          />
        </button>
        {header}
      </div>

      <div
        ref={scrollRef}
        data-scroll
        className={cn(
          "min-h-0 flex-1 overscroll-contain",
          snap === "full" ? "overflow-y-auto" : "overflow-y-hidden",
        )}
        onFocus={(e) => {
          // Keyboard: focused element outside the visible part → pull the sheet up
          if (snap === "full") return;
          const sheet = sheetRef.current;
          if (!sheet) return;
          // Measured at the resting position, not at a possibly running animation
          const r = (e.target as HTMLElement).getBoundingClientRect();
          const inSheet = r.top - sheet.getBoundingClientRect().top;
          // Large containers (e.g. the detail view) only if their start is covered
          const edge = layout.viewport - visible[snap] + inSheet + (r.height < 200 ? r.height : 40);
          if (edge > layout.viewport - layout.safeBottom) onSnapChange("full");
        }}
      >
        {children}
      </div>

      <div
        ref={safeBottomRef}
        aria-hidden
        className="pointer-events-none invisible absolute h-[env(safe-area-inset-bottom)] w-px"
      />
    </div>
  );
}
