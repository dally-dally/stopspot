import { useEffect, useId, useRef } from "react";
import type { AddressSearch } from "../hooks/useAddressSearch";
import { cn } from "../utils/cn";

export default function SearchBox({ search }: { search: AddressSearch }) {
  const formRef = useRef<HTMLFormElement>(null);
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
      }}
      className="relative mt-4"
    >
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 focus-within:border-blue-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-100">
        <span className="text-slate-400" aria-hidden>
          🔍
        </span>
        <input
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
          className="w-full bg-transparent py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400"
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
          className="my-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700"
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
              }}
              className={cn(
                "block w-full cursor-pointer px-3 py-2 text-left transition hover:bg-slate-50",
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
