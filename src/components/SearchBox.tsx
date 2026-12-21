import { useEffect, useId, useRef } from "react";
import type { AddressSearch } from "../hooks/useAddressSearch";
import { cn } from "../utils/cn";

/** Auf Touch-Geräten nach der Auswahl die Bildschirmtastatur schließen, damit die Karte frei wird. */
function dismissKeyboard(input: HTMLInputElement | null) {
  if (window.matchMedia("(pointer: coarse)").matches) input?.blur();
}

export default function SearchBox({
  search,
  className,
  variant = "default",
}: {
  search: AddressSearch;
  className?: string;
  /** „floating“: schwebt über der Karte (mobil) */
  variant?: "default" | "floating";
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;
  const { setOpen } = search;

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (formRef.current && !formRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [setOpen]);

  return (
    <form
      ref={formRef}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        search.submit();
        dismissKeyboard(inputRef.current);
      }}
      className={cn("relative mt-4", className)}
    >
      <div
        className={cn(
          "flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 focus-within:border-blue-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100",
          variant === "floating" &&
            "rounded-2xl border-transparent bg-white pl-4 pr-1.5 shadow-lg shadow-slate-900/15 ring-1 ring-slate-900/5",
        )}
      >
        <span className="text-slate-400" aria-hidden>
          🔍
        </span>
        <input
          ref={inputRef}
          enterKeyHint="search"
          value={search.query}
          onChange={(e) => search.onInput(e.target.value)}
          onKeyDown={search.onKeyDown}
          onFocus={() => search.suggestions.length && setOpen(true)}
          placeholder="z. B. Torstraße 1, Berlin"
          aria-label="Adresse in Berlin"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={search.open}
          aria-controls={listId}
          aria-activedescendant={
            search.open && search.activeIndex >= 0 ? optionId(search.activeIndex) : undefined
          }
          autoComplete="off"
          className="w-full bg-transparent py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 max-lg:text-base"
        />
        {search.searching && (
          <span
            role="status"
            aria-label="Suche läuft"
            className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600"
          />
        )}
        <button
          type="submit"
          className="my-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 max-lg:min-h-9 max-lg:px-3.5 max-lg:text-sm"
        >
          Suchen
        </button>
      </div>

      {search.open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Adressvorschläge"
          className="absolute left-0 right-0 top-full z-[1200] mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
        >
          {search.suggestions.map((s, i) => (
            <li
              key={s.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === search.activeIndex}
              // mousedown statt click, damit das Eingabefeld den Fokus behält
              onMouseDown={(e) => {
                e.preventDefault();
                search.choose(s);
                dismissKeyboard(inputRef.current);
              }}
              className={cn(
                "block w-full cursor-pointer px-3 py-2 text-left transition hover:bg-slate-50 max-lg:py-3",
                i === search.activeIndex && "bg-slate-100 hover:bg-slate-100",
              )}
            >
              <p className="truncate text-sm font-medium text-slate-800">{s.short}</p>
              <p className="truncate text-[11px] text-slate-400">{s.label}</p>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
