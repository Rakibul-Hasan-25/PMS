
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";

export interface SearchableSelectOption {
  value: string;
  label: string;
}

interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  allowClear?: boolean;
  onSearchChange?: (value:string) => void;
}

export default function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Select an option",
  searchPlaceholder = "Search...",
  disabled = false,
  allowClear = false,
  onSearchChange,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find(
    (option) => option.value === value,
  );

  const filteredOptions = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return options;

    return options.filter((option) =>
      option.label.toLowerCase().includes(term),
    );
  }, [options, search]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setSearch("");
      }
    }

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  function selectOption(optionValue: string) {
    onChange(optionValue);
    setOpen(false);
    setSearch("");
    onSearchChange?.("");
  }

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setOpen((previous) => !previous);
          setSearch("");
          onSearchChange?.("");
        }}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-left text-sm text-gray-900 outline-none transition hover:border-gray-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400"
      >
        <span
          className={
            selectedOption ? "truncate" : "truncate text-gray-400"
          }
        >
          {selectedOption?.label ?? placeholder}
        </span>

        <ChevronDown
          size={16}
          className={`shrink-0 text-gray-400 transition ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && !disabled && (
        <div className="absolute left-0 top-full z-60 mt-1 w-full min-w-55 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
          <div className="border-b border-gray-100 p-2">
            <div className="flex items-center gap-2 rounded-lg border border-gray-200 px-3">
              <Search size={15} className="shrink-0 text-gray-400" />

              <input
                autoFocus
                value={search}
                onChange={(event) => {setSearch(event.target.value);onSearchChange?.(event.target.value);}}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent py-2.5 text-sm text-gray-900 outline-none placeholder:text-gray-400"
              />

              {search && (
                <button
                  type="button"
                  onClick={() => {setSearch("");onSearchChange?.("");}}
                  className="text-gray-400 hover:text-gray-700"
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto p-1">
            {allowClear && value && (
              <button
                type="button"
                onClick={() => selectOption("")}
                className="w-full rounded-lg px-3 py-2 text-left text-sm text-gray-500 transition hover:bg-gray-50"
              >
                Clear selection
              </button>
            )}

            {filteredOptions.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-gray-500">
                No matching results found.
              </p>
            ) : (
              filteredOptions.slice(0,100).map((option) => {
                const selected = option.value === value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => selectOption(option.value)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                      selected
                        ? "bg-emerald-50 font-medium text-emerald-700"
                        : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    <span className="truncate">{option.label}</span>

                    {selected && (
                      <Check
                        size={16}
                        className="shrink-0 text-emerald-600"
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div className="border-t border-gray-100 px-3 py-2">
            <p className="text-xs text-gray-400">
              {filteredOptions.length} result
              {filteredOptions.length === 1 ? "" : "s"}
              {filteredOptions.length > 100 ? " — refine your search to see more" : ""}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
