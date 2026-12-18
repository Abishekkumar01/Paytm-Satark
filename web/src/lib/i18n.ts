"use client";
// i18n without a shared dictionary file: every feature area keeps its own `Dict` next to its components and calls
// `useT(dict)`. Missing keys fall back to English, then to the key itself. Languages: en, hi, kn.
import { useApp } from "@/components/providers";
import type { Lang } from "./types";

export type Dict<K extends string = string> = { en: Record<K, string> } & Partial<Record<Exclude<Lang, "en">, Partial<Record<K, string>>>>;

export function useT<K extends string>(dict: Dict<K>) {
  const { lang } = useApp();
  return (key: K, vars?: Record<string, string | number>) => {
    let s = (dict[lang] as Record<K, string> | undefined)?.[key] ?? dict.en[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };
}

export const LANGS: { code: Lang; label: string; native: string }[] = [
  { code: "en", label: "English", native: "English" },
  { code: "hi", label: "Hindi", native: "हिंदी" },
  { code: "kn", label: "Kannada", native: "ಕನ್ನಡ" },
];
