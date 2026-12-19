import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Ellipsis, Search, Trophy, Users, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import type { DatabaseSuggestionDto } from "@/engine/types";
import { cn } from "@/lib/utils";
import { Stone } from "./Stone";
import type { DatabaseTag, PlayerColor } from "./useDatabase";

/** How many players, and how many tournaments, are offered at once. */
const SUGGESTIONS = 8;
/** How long typing pauses before suggestions are asked for. */
const DEBOUNCE_MS = 80;

/** What can be picked under the box: a player or tournament found, or the
 * text typed as a keyword. */
type Option =
  | { kind: "suggestion"; suggestion: DatabaseSuggestionDto }
  | { kind: "keyword"; text: string };

const COLORS: { color: PlayerColor; label: string; text: string }[] = [
  { color: "any", label: "Either", text: "in either colour" },
  { color: "black", label: "Black", text: "with Black" },
  { color: "white", label: "White", text: "with White" },
];

function ColorIcon({ color }: { color: PlayerColor }) {
  return color === "any" ? (
    <Users className="size-3.5 shrink-0" />
  ) : (
    <Stone color={color} />
  );
}

function sameTag(a: DatabaseTag, b: DatabaseTag): boolean {
  if (a.kind === "keyword" || b.kind === "keyword") {
    return (
      a.kind === "keyword" &&
      b.kind === "keyword" &&
      a.text.toLowerCase() === b.text.toLowerCase()
    );
  }
  return a.kind === b.kind && a.id === b.id;
}

function tagOf(option: Option, color: PlayerColor = "any"): DatabaseTag {
  if (option.kind === "keyword") return { kind: "keyword", text: option.text };
  const s = option.suggestion;
  return s.kind === "player"
    ? { kind: "player", id: s.id, name: s.name, color }
    : { kind: "event", id: s.id, name: s.name };
}

/** The options come in groups: players, events, then the keyword. */
function optionGroup(o: Option): string {
  return o.kind === "keyword" ? "keyword" : o.suggestion.kind;
}

function optionKey(o: Option): string {
  return o.kind === "keyword"
    ? "keyword"
    : `${o.suggestion.kind}-${o.suggestion.id}`;
}

function TagIcon({ tag }: { tag: DatabaseTag }) {
  const icon = "size-3.5 shrink-0";
  switch (tag.kind) {
    case "player":
      return <ColorIcon color={tag.color} />;
    case "event":
      return <Trophy className={icon} />;
    case "keyword":
      return <Search className={icon} />;
  }
}

function tagText(tag: DatabaseTag): string {
  return tag.kind === "keyword" ? `“${tag.text}”` : tag.name;
}

function tagTitle(tag: DatabaseTag): string {
  switch (tag.kind) {
    case "player":
      return `Player ${COLORS.find((c) => c.color === tag.color)?.text}: ${tag.name}`;
    case "event":
      return `Event: ${tag.name}`;
    case "keyword":
      return `In a player's or the event's name: ${tag.text}`;
  }
}

/**
 * The Database tab's search box: players and tournaments suggested as a
 * name is typed, each picked one kept as a tag. Every player's tag must
 * hold (in the colour chosen from its menu), and any one event's;
 * text not picked from the suggestions is kept as a keyword.
 */
export function DatabaseTagsInput({
  tags,
  onChangeTags,
  onSuggest,
  inputRef: givenInputRef,
}: {
  tags: DatabaseTag[];
  onChangeTags: (tags: DatabaseTag[]) => void;
  onSuggest: (text: string, limit: number) => Promise<DatabaseSuggestionDto[]>;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const [text, setText] = useState("");
  const [suggestions, setSuggestions] = useState<DatabaseSuggestionDto[]>([]);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  /** Closed with Escape or a click away, until the text changes. */
  const [dismissed, setDismissed] = useState(false);
  /** The suggestion whose colour menu is open, by its key. */
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const ownInputRef = useRef<HTMLInputElement>(null);
  const inputRef = givenInputRef ?? ownInputRef;
  const anchorRef = useRef<HTMLDivElement>(null);
  /** Each request's number: an answer to an older one is dropped. */
  const seq = useRef(0);
  const listId = useId();

  const query = text.trim();
  useEffect(() => {
    const n = ++seq.current;
    if (query === "") {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(() => {
      onSuggest(query, SUGGESTIONS)
        .then((s) => {
          if (n === seq.current) setSuggestions(s);
        })
        .catch(() => {
          if (n === seq.current) setSuggestions([]);
        });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query, onSuggest]);

  const options: Option[] =
    query === ""
      ? []
      : [
          ...suggestions
            .map((s): Option => ({ kind: "suggestion", suggestion: s }))
            .filter((o) => !tags.some((t) => sameTag(t, tagOf(o)))),
          { kind: "keyword", text: query },
        ];
  const open =
    (focused || menuFor !== null) && !dismissed && options.length > 0;
  const current = Math.min(active, options.length - 1);

  const pick = (option: Option, color?: PlayerColor) => {
    const tag = tagOf(option, color);
    if (!tags.some((t) => sameTag(t, tag))) onChangeTags([...tags, tag]);
    setText("");
    setActive(0);
    inputRef.current?.focus();
  };

  const remove = (index: number) => {
    onChangeTags(tags.filter((_, i) => i !== index));
    inputRef.current?.focus();
  };

  const setColor = (index: number, color: PlayerColor) => {
    onChangeTags(
      tags.map((t, i) =>
        i === index && t.kind === "player" ? { ...t, color } : t,
      ),
    );
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Keys that pick or confirm a word in an input method are its own.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        if (options.length === 0) return;
        e.preventDefault();
        if (!open) {
          setDismissed(false);
          return;
        }
        const step = e.key === "ArrowDown" ? 1 : -1;
        setActive((current + step + options.length) % options.length);
        break;
      }
      case "ArrowRight": {
        // At the end of the text: the active player's colour menu.
        const o = options[current];
        const input = e.currentTarget;
        if (
          !open ||
          o?.kind !== "suggestion" ||
          o.suggestion.kind !== "player" ||
          input.selectionStart !== input.value.length
        ) {
          return;
        }
        e.preventDefault();
        setMenuFor(optionKey(o));
        break;
      }
      case "Enter":
        if (!open) return;
        e.preventDefault();
        pick(options[current]);
        break;
      case "Escape":
        if (open) {
          e.preventDefault();
          setDismissed(true);
        } else if (text !== "") {
          e.preventDefault();
          setText("");
        }
        break;
      case "Backspace":
        if (text === "" && tags.length > 0) {
          e.preventDefault();
          remove(tags.length - 1);
        }
        break;
    }
  };

  const optionId = (i: number) => `${listId}-${i}`;

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <div
          ref={anchorRef}
          className={cn(
            "flex min-h-9 w-full cursor-text flex-wrap items-center gap-1 rounded-md border border-input bg-transparent px-2 py-1 text-sm shadow-xs transition-colors dark:bg-input/30",
            // A thicker border, the padding keeping the content in place.
            focused && "border-2 border-ring px-[7px] py-[3px]",
          )}
          onMouseDown={(e) => {
            // A click on the box but off the input still types into it.
            if (e.target === e.currentTarget) {
              e.preventDefault();
              inputRef.current?.focus();
            }
          }}
        >
          <Search className="size-4 shrink-0 text-muted-foreground" />
          {tags.map((tag, i) => (
            <span
              key={
                tag.kind === "keyword"
                  ? `k-${tag.text}`
                  : `${tag.kind}-${tag.id}`
              }
              className="flex h-6 max-w-full min-w-0 items-center gap-1 rounded-sm bg-secondary pr-0.5 pl-1.5 text-xs text-secondary-foreground"
            >
              {tag.kind === "player" ? (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      className="flex min-w-0 items-center gap-1"
                      title={tagTitle(tag)}
                    >
                      <TagIcon tag={tag} />
                      <span className="truncate">{tagText(tag)}</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    onCloseAutoFocus={(e) => {
                      e.preventDefault();
                      inputRef.current?.focus();
                    }}
                  >
                    <DropdownMenuRadioGroup
                      value={tag.color}
                      onValueChange={(c) => setColor(i, c as PlayerColor)}
                    >
                      {COLORS.map((c) => (
                        <DropdownMenuRadioItem key={c.color} value={c.color}>
                          <ColorIcon color={c.color} />
                          {c.label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <span
                  className="flex min-w-0 items-center gap-1"
                  title={tagTitle(tag)}
                >
                  <TagIcon tag={tag} />
                  <span className="truncate">{tagText(tag)}</span>
                </span>
              )}
              <button
                type="button"
                className="rounded-sm p-0.5 text-muted-foreground hover:bg-background/60 hover:text-foreground"
                aria-label={`Remove ${tagText(tag)}`}
                onClick={() => remove(i)}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open ? optionId(current) : undefined}
            aria-label="Search players and events"
            className="h-6 min-w-24 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
            placeholder={tags.length === 0 ? "Player, event…" : ""}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setActive(0);
              setDismissed(false);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={onKeyDown}
          />
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        className="max-h-80 w-(--radix-popper-anchor-width) overflow-y-auto p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => {
          // The box itself, or a colour menu (a layer of its own).
          if (
            anchorRef.current?.contains(e.target as Node) ||
            menuFor !== null
          ) {
            e.preventDefault();
          } else {
            setDismissed(true);
          }
        }}
      >
        <div id={listId} role="listbox" aria-label="Suggestions">
          {options.map((o, i) => (
            <Fragment key={optionKey(o)}>
              {i > 0 && optionGroup(options[i - 1]) !== optionGroup(o) && (
                <div role="separator" className="-mx-1 my-1 h-px bg-border" />
              )}
              <div
                id={optionId(i)}
                role="option"
                aria-selected={i === current}
                className={cn(
                  "flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm select-none",
                  i === current && "bg-accent text-accent-foreground",
                )}
                // Keeps the focus in the input.
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => i !== current && setActive(i)}
                onClick={() => pick(o)}
              >
                {o.kind === "keyword" ? (
                  <>
                    <Search className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 truncate">
                      Names holding “{o.text}”
                    </span>
                  </>
                ) : (
                  <>
                    {o.suggestion.kind === "player" ? (
                      <Users className="size-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <Trophy className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="min-w-0 truncate">
                      {o.suggestion.name}
                    </span>
                    {o.suggestion.detail && (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {o.suggestion.detail}
                      </span>
                    )}
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
                      {o.suggestion.games.toLocaleString()}
                    </span>
                    {o.suggestion.kind === "player" ? (
                      <ColorMenu
                        name={o.suggestion.name}
                        open={menuFor === optionKey(o)}
                        onOpenChange={(on) =>
                          setMenuFor(on ? optionKey(o) : null)
                        }
                        onPick={(color) => pick(o, color)}
                        onClosed={() => inputRef.current?.focus()}
                      />
                    ) : (
                      // Keeps the counts of every row in one column.
                      <span className="size-6 shrink-0" />
                    )}
                  </>
                )}
              </div>
            </Fragment>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** A player's suggestion's menu: the player picked in either colour, or
 * with Black or White. */
function ColorMenu({
  name,
  open,
  onOpenChange,
  onPick,
  onClosed,
}: {
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (color: PlayerColor) => void;
  onClosed: () => void;
}) {
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          tabIndex={-1}
          className="-my-1 flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground data-[state=open]:bg-background data-[state=open]:text-foreground"
          aria-label={`${name} in a colour`}
          // The row picks the player in either colour.
          onClick={(e) => e.stopPropagation()}
        >
          <Ellipsis className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        // Events in a portal still reach the row in React: not its click.
        onClick={(e) => e.stopPropagation()}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          onClosed();
        }}
      >
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          {name}
        </DropdownMenuLabel>
        {COLORS.map((c) => (
          <DropdownMenuItem key={c.color} onSelect={() => onPick(c.color)}>
            <ColorIcon color={c.color} />
            {c.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
