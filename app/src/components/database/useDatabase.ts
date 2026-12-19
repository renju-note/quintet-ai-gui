import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { EngineClient } from "@/engine/client";
import type {
  DatabaseInfoDto,
  DatabaseQueryDto,
  DatabaseSearchDto,
  DatabaseSuggestionDto,
  GameResultDto,
  PointDto,
} from "@/engine/types";
import {
  forgetDatabase,
  rememberFile,
  rememberPath,
  rememberedDatabase,
  rememberedFile,
} from "./remembered";

/** The rules a search keeps: all, RenjuNet's categories, or one rule's id. */
export type RuleFilter = "all" | "renju" | "gomoku" | `${number}`;

/** The colour a player's tag asks for. */
export type PlayerColor = "any" | "black" | "white";

/** One tag of the search box: a player or tournament picked from the
 * suggestions, or text kept as a keyword. */
export type DatabaseTag =
  | { kind: "player"; id: number; name: string; color: PlayerColor }
  | { kind: "event"; id: number; name: string }
  | { kind: "keyword"; text: string };

/** The Database tab's search, as set. */
export interface DatabaseFilters {
  /** Only the games that reach the board's position. */
  usePosition: boolean;
  /** The search box's tags: every player's and keyword's must hold, and
   * any one event's. */
  tags: DatabaseTag[];
  yearFrom: string;
  yearTo: string;
  rule: RuleFilter;
  /** Any of these results; none for any. */
  results: DecidedResult[];
}

/** A result a search can ask for. */
export type DecidedResult = Exclude<GameResultDto, "unknown">;

export const DEFAULT_DATABASE_FILTERS: DatabaseFilters = {
  usePosition: true,
  tags: [],
  yearFrom: "",
  yearTo: "",
  rule: "all",
  results: [],
};

/** Whether the search conditions are the defaults, as typed or not. */
export function filtersAreDefault(f: DatabaseFilters): boolean {
  const d = DEFAULT_DATABASE_FILTERS;
  return (
    f.usePosition === d.usePosition &&
    f.tags.length === 0 &&
    f.yearFrom.trim() === d.yearFrom &&
    f.yearTo.trim() === d.yearTo &&
    f.rule === d.rule &&
    f.results.length === 0
  );
}

const PAGE = 100;
/** How long typing pauses before a search. */
const DEBOUNCE_MS = 200;

export interface DatabaseState {
  info: DatabaseInfoDto | null;
  /** The file's name. */
  name: string;
  /** Whether a file is being read. */
  opening: boolean;
  filters: DatabaseFilters;
  setFilters: (f: DatabaseFilters) => void;
  /** Up to `limit` players and tournaments whose names hold `text`. */
  suggest: (text: string, limit: number) => Promise<DatabaseSuggestionDto[]>;
  /** The latest search's result, with the position it was for. */
  result: DatabaseSearchDto | null;
  resultKey: string | null;
  searching: boolean;
  /** The position searched for, in the result's orientation. */
  position: PointDto[] | null;
  open: () => void;
  openFile: (file: File) => Promise<void>;
  close: () => void;
  loadMore: () => void;
}

function year(s: string): number | null {
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
}

function ruleIds(info: DatabaseInfoDto, rule: RuleFilter): number[] {
  switch (rule) {
    case "all":
      return [];
    case "renju":
      return info.rules.filter((r) => r.category === 1).map((r) => r.id);
    case "gomoku":
      return info.rules.filter((r) => r.category === 2).map((r) => r.id);
    default:
      return [Number(rule)];
  }
}

/** The ids of the tags of `kind` (and, for players, `color`). */
function tagIds(
  tags: DatabaseTag[],
  kind: "player" | "event",
  color?: PlayerColor,
): number[] {
  return tags.flatMap((t) =>
    t.kind === kind && (t.kind !== "player" || t.color === color) ? [t.id] : [],
  );
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The games database the user opened, and the search of the Database tab:
 * run again whenever the form or, with `usePosition`, the board's position
 * (`moves`, named by `movesKey`) changes.
 */
export function useDatabase(
  client: EngineClient,
  moves: PointDto[],
  movesKey: string,
  /** Whether the Database tab is shown: only then is the database searched. */
  active: boolean,
  /** Asks for the browser's file picker. */
  pickFile: () => void,
): DatabaseState {
  const [info, setInfo] = useState<DatabaseInfoDto | null>(null);
  const [name, setName] = useState("");
  const [opening, setOpening] = useState(false);
  const [filters, setFilters] = useState(DEFAULT_DATABASE_FILTERS);
  const [result, setResult] = useState<DatabaseSearchDto | null>(null);
  const [resultKey, setResultKey] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  /** Each search's number: an answer to an older one is dropped. */
  const seq = useRef(0);

  const position = filters.usePosition ? moves : null;
  const queryKey = filters.usePosition ? movesKey : null;
  const query = useMemo((): DatabaseQueryDto | null => {
    if (info === null) return null;
    return {
      position,
      black: "",
      white: "",
      ignoreColors: true,
      tournament: "",
      playerIds: tagIds(filters.tags, "player", "any"),
      blackIds: tagIds(filters.tags, "player", "black"),
      whiteIds: tagIds(filters.tags, "player", "white"),
      tournamentIds: tagIds(filters.tags, "event"),
      keywords: filters.tags.flatMap((t) =>
        t.kind === "keyword" ? [t.text] : [],
      ),
      yearFrom: year(filters.yearFrom),
      yearTo: year(filters.yearTo),
      rules: ruleIds(info, filters.rule),
      result: null,
      results: filters.results,
      offset: 0,
      limit: PAGE,
    };
    // `position` changes with `movesKey` (`queryKey`).
  }, [info, filters, queryKey]);

  useEffect(() => {
    if (query === null || !active) return;
    const n = ++seq.current;
    setSearching(true);
    const timer = window.setTimeout(() => {
      client
        .searchDatabase(query)
        .then((r) => {
          if (n !== seq.current) return;
          setResult(r);
          setResultKey(queryKey);
        })
        .catch((err) => {
          if (n !== seq.current) return;
          setResult(null);
          toast.error("Could not search the database", {
            description: errorText(err),
          });
        })
        .finally(() => {
          if (n === seq.current) setSearching(false);
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [client, query, queryKey, active]);

  const loadMore = useCallback(() => {
    if (query === null || result === null) return;
    const n = seq.current;
    client
      .searchDatabase({ ...query, offset: result.games.length })
      .then((more) => {
        if (n !== seq.current) return;
        setResult((prev) =>
          prev === null ? more : { ...prev, games: [...prev.games, ...more.games] },
        );
      })
      .catch((err) =>
        toast.error("Could not search the database", {
          description: errorText(err),
        }),
      );
  }, [client, query, result]);

  const suggest = useCallback(
    (text: string, limit: number) => client.suggestDatabase(text, limit),
    [client],
  );

  const opened = useCallback(
    (next: DatabaseInfoDto, fileName: string, again = false) => {
      seq.current++;
      setResult(null);
      setResultKey(null);
      setInfo(next);
      setName(fileName);
      toast.success(
        again ? "Opened the last games database" : "Opened the games database",
        { description: `${fileName}: ${next.games.toLocaleString()} games` },
      );
    },
    [],
  );

  /** Whether the database opened last has been opened again, or tried. */
  const reopened = useRef(false);
  useEffect(() => {
    if (!active || reopened.current || info !== null || opening) return;
    reopened.current = true;
    const last = rememberedDatabase();
    if (last === null) return;
    setOpening(true);
    (async () => {
      if (last.kind === "path") {
        if (!client.openDatabasePath) throw new Error("cannot read a path here");
        return client.openDatabasePath(last.path);
      }
      const bytes = await rememberedFile();
      if (bytes === null) throw new Error("the kept file is gone");
      return client.loadDatabase(bytes);
    })()
      .then((next) => opened(next, last.name, true))
      .catch((err) => {
        void forgetDatabase();
        toast.error("Could not open the last games database", {
          description: `${last.name}: ${errorText(err)}`,
        });
      })
      .finally(() => setOpening(false));
  }, [active, client, info, opened, opening]);

  const openFile = useCallback(
    async (file: File) => {
      setOpening(true);
      try {
        opened(await client.loadDatabase(await file.arrayBuffer()), file.name);
        // Kept to open again at the next start: the browser cannot read
        // the file again by itself.
        rememberFile(file, file.name).catch((err) =>
          toast.warning("This database will not be opened at the next start", {
            description: errorText(err),
          }),
        );
      } catch (err) {
        setInfo(null);
        toast.error("Could not open the database", { description: errorText(err) });
      } finally {
        setOpening(false);
      }
    },
    [client, opened],
  );

  const open = useCallback(() => {
    const dialog = client.openDatabaseFile;
    if (!dialog) {
      pickFile();
      return;
    }
    setOpening(true);
    dialog()
      .then((next) => {
        if (next === null) return;
        opened(next.info, next.name);
        void rememberPath(next.path, next.name);
      })
      .catch((err) => {
        setInfo(null);
        toast.error("Could not open the database", { description: errorText(err) });
      })
      .finally(() => setOpening(false));
  }, [client, opened, pickFile]);

  const close = useCallback(() => {
    seq.current++;
    void forgetDatabase();
    void client.closeDatabase();
    setInfo(null);
    setName("");
    setResult(null);
    setResultKey(null);
    setSearching(false);
  }, [client]);

  return {
    info,
    name,
    opening,
    filters,
    setFilters,
    suggest,
    result,
    resultKey,
    searching,
    position,
    open,
    openFile,
    close,
    loadMore,
  };
}
