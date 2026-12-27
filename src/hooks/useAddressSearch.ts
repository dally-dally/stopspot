import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { pointPlace, reverseGeocode, searchAddress, suggestAddresses } from "../lib/geocoding";
import { isAbortError } from "../lib/http";
import type { GeoPoint, Place } from "../lib/types";

const MIN_QUERY_LENGTH = 3;
const DEBOUNCE_MS = 450;

interface Options {
  onPlace: (place: Place) => void;
  onError: (message: string | null) => void;
}

export function useAddressSearch({ onPlace, onError }: Options) {
  const [query, setQuery] = useState("");
  // true while the text was typed by the user and has not been applied yet
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<{ query: string; places: Place[] }>({
    query: "",
    places: [],
  });
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [suggesting, setSuggesting] = useState(false);
  const [resolving, setResolving] = useState(false);
  // Every new input (typing, selection, search, map click) invalidates older responses.
  const resolveSeq = useRef(0);

  const trimmed = query.trim();
  const suggestions = editing && trimmed.length >= MIN_QUERY_LENGTH ? result.places : [];
  const suggestionsAreCurrent = result.query === trimmed;

  useEffect(() => {
    if (!editing || trimmed.length < MIN_QUERY_LENGTH) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      setSuggesting(true);
      try {
        const places = await suggestAddresses(trimmed, ctrl.signal);
        setResult({ query: trimmed, places });
        setActiveIndex(-1);
        setOpen(true);
      } catch (e) {
        if (!isAbortError(e)) setResult({ query: trimmed, places: [] });
      } finally {
        setSuggesting(false);
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [trimmed, editing]);

  /** Sets the text in the search box without triggering a new suggestion search. */
  const showPlace = useCallback((place: Place) => {
    setQuery(place.short);
    setEditing(false);
    setOpen(false);
  }, []);

  const apply = (place: Place) => {
    showPlace(place);
    onPlace(place);
  };

  /** Selection from the suggestion list – discards a search that may still be running. */
  const choose = (place: Place) => {
    resolveSeq.current++;
    setResolving(false);
    apply(place);
  };

  /** Map click/geolocation: the origin applies immediately, the address is filled in later. */
  const pickPoint = async (p: GeoPoint) => {
    const seq = ++resolveSeq.current;
    setResolving(false);
    apply(pointPlace(p));
    const place = await reverseGeocode(p);
    if (seq === resolveSeq.current) showPlace(place);
  };

  const resolve = async (text: string) => {
    const seq = ++resolveSeq.current;
    setResolving(true);
    onError(null);
    try {
      const places = await searchAddress(text);
      if (seq !== resolveSeq.current) return;
      if (places.length) apply(places[0]);
      else onError("Adresse in Berlin nicht gefunden.");
    } catch {
      if (seq === resolveSeq.current) onError("Adresssuche nicht erreichbar.");
    } finally {
      if (seq === resolveSeq.current) setResolving(false);
    }
  };

  const submit = () => {
    if (!trimmed) return;
    if (suggestionsAreCurrent && suggestions.length) {
      choose(suggestions[Math.max(activeIndex, 0)]);
    } else {
      void resolve(trimmed);
    }
  };

  const runSearch = (text: string) => {
    setQuery(text);
    setEditing(false);
    setOpen(false);
    void resolve(text);
  };

  const onInput = (text: string) => {
    resolveSeq.current++;
    setResolving(false);
    setQuery(text);
    setEditing(true);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!suggestions.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setOpen(true);
      setActiveIndex((i) => (open ? (i + step + suggestions.length) % suggestions.length : 0));
    } else if (e.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return {
    query,
    suggestions,
    open: open && suggestions.length > 0,
    setOpen,
    activeIndex,
    searching: suggesting || resolving,
    onInput,
    onKeyDown,
    submit,
    choose,
    pickPoint,
    runSearch,
  };
}

export type AddressSearch = ReturnType<typeof useAddressSearch>;
