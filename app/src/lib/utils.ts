import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Combines conditional class values and resolves Tailwind CSS conflicts. */
export function cn(...classLists: ClassValue[]): string {
  return twMerge(clsx(classLists));
}
