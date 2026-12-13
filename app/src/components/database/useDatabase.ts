import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { EngineClient } from "@/engine/client";
import type {
  DatabaseInfoDto,
  DatabaseQueryDto,
  DatabaseSearchDto,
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

/** The Database tab's search form, as typed. */
export interface DatabaseFilters {
  /** Only the games that reach the board's position. */
  usePosition: boolean;
  black: string;
  white: string;
  ignoreColors: boolean;
  tournament: string;
  yearFrom: string;
  yearTo: string;
  rule: RuleFilter;
  result: GameResultDto | "any";
}

export const DEFAULT_DATABASE_FILTERS: DatabaseFilters = {
  usePosition: true,
  black: "",
  white: "",
  ignoreColors: true,
  tournament: "",
  yearFrom: "",
  yearTo: "",
  rule: "all",
  result: "any",
};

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
  /** The latest search's result, with the position it was for. */
  result: DatabaseSearchDto | null;
  resultKey: string | null;
  searching: boolean;
  /** The position searched for, in the result's orientation: what a game
   * found is turned to. */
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
      black: filters.black,
      white: filters.white,
      ignoreColors: filters.ignoreColors,
      tournament: filters.tournament,
      yearFrom: year(filters.yearFrom),
      yearTo: year(filters.yearTo),
      rules: ruleIds(info, filters.rule),
      result: filters.result === "any" ? null : filters.result,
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
