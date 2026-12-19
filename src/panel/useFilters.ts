import { useEffect, useRef, useState } from "react";
import { FILTERS_SETTING_KEY, SEARCH_SCOPES, SORT_KEYS, STATUS_FILTERS, TYPE_FILTERS } from "../shared/types";
import type { MethodFilter, SearchScope, SortDir, SortKey, StatusFilter, TypeFilter } from "../shared/types";

interface Filters {
  search: string;
  searchScope: SearchScope;
  type: TypeFilter[];
  status: StatusFilter[];
  method: MethodFilter[];
  domain: string;
  sort: SortKey;
  sortDir: SortDir;
  errorsOnly: boolean;
}

const DEFAULT_FILTERS: Filters = {
  search: "",
  searchScope: "all",
  type: [],
  status: [],
  method: [],
  domain: "",
  sort: "time",
  sortDir: "asc",
  errorsOnly: false,
};

const TYPES: TypeFilter[] = [...TYPE_FILTERS];
const STATUSES: StatusFilter[] = [...STATUS_FILTERS];
const METHODS: MethodFilter[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

function asList<T extends string>(value: unknown, allowed: T[]): T[] {
  if (Array.isArray(value)) return value.filter((entry): entry is T => allowed.includes(entry as T));
  if (typeof value === "string" && allowed.includes(value as T)) return [value as T];
  return [];
}

function parseDomain(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

function parseSort(value: unknown): SortKey {
  if (typeof value === "string" && (SORT_KEYS as readonly string[]).includes(value)) {
    return value as SortKey;
  }
  return DEFAULT_FILTERS.sort;
}

function parseSortDir(value: unknown): SortDir {
  return value === "desc" ? "desc" : "asc";
}

function parseScope(value: unknown): SearchScope {
  if (typeof value === "string" && (SEARCH_SCOPES as readonly string[]).includes(value)) {
    return value as SearchScope;
  }
  return DEFAULT_FILTERS.searchScope;
}

function parseTypes(value: unknown): TypeFilter[] {
  if (value === "fetch/xhr") return ["fetch", "xhr"];
  if (value === "all") return [];
  return asList(value, TYPES);
}

function toggleValue<T>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

const SEARCH_SAVE_DELAY = 300;

export function useFilters() {
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const pendingSearch = useRef<Filters | null>(null);
  const searchTimer = useRef<number | undefined>(undefined);

  function writeFilters(next: Filters) {
    void chrome.storage?.local.set({ [FILTERS_SETTING_KEY]: next });
  }

  function cancelPendingSearch() {
    window.clearTimeout(searchTimer.current);
    pendingSearch.current = null;
  }

  function flushSearch() {
    const pending = pendingSearch.current;
    cancelPendingSearch();
    if (pending) writeFilters(pending);
  }

  useEffect(() => {
    if (!chrome.storage?.local) return;
    void chrome.storage.local.get({ [FILTERS_SETTING_KEY]: DEFAULT_FILTERS }, (result) => {
      const saved = result[FILTERS_SETTING_KEY] as Partial<Filters> | undefined;
      if (!saved) return;
      setFilters({
        search: typeof saved.search === "string" ? saved.search : DEFAULT_FILTERS.search,
        searchScope: parseScope(saved.searchScope),
        type: parseTypes(saved.type),
        status: asList(saved.status, STATUSES),
        method: asList(saved.method, METHODS),
        domain: parseDomain(saved.domain ?? (saved as { domains?: unknown }).domains),
        sort: parseSort(saved.sort),
        sortDir: parseSortDir(saved.sortDir),
        errorsOnly: saved.errorsOnly === true,
      });
    });
  }, []);

  useEffect(() => {
    window.addEventListener("pagehide", flushSearch);
    return () => {
      window.removeEventListener("pagehide", flushSearch);
      flushSearch();
    };
  }, []);

  function update(next: Filters) {
    cancelPendingSearch();
    setFilters(next);
    writeFilters(next);
  }

  function updateSearch(next: Filters) {
    setFilters(next);
    pendingSearch.current = next;
    window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => {
      pendingSearch.current = null;
      writeFilters(next);
    }, SEARCH_SAVE_DELAY);
  }

  return {
    search: filters.search,
    onSearch: (value: string) => updateSearch({ ...filters, search: value }),
    searchScope: filters.searchScope,
    onSearchScope: (value: SearchScope) => update({ ...filters, searchScope: value }),
    type: filters.type,
    toggleType: (value: TypeFilter) =>
      update({ ...filters, type: toggleValue(filters.type, value) }),
    clearTypes: () => update({ ...filters, type: [] }),
    status: filters.status,
    toggleStatus: (value: StatusFilter) =>
      update({ ...filters, status: toggleValue(filters.status, value) }),
    method: filters.method,
    toggleMethod: (value: MethodFilter) =>
      update({ ...filters, method: toggleValue(filters.method, value) }),
    domain: filters.domain,
    onDomain: (value: string) => update({ ...filters, domain: value }),
    sort: filters.sort,
    onSort: (value: SortKey) => update({ ...filters, sort: value }),
    sortDir: filters.sortDir,
    onSortDir: (value: SortDir) => update({ ...filters, sortDir: value }),
    errorsOnly: filters.errorsOnly,
    onErrorsOnly: (value: boolean) => update({ ...filters, errorsOnly: value }),
    resetFilters: () => update(DEFAULT_FILTERS),
  };
}
