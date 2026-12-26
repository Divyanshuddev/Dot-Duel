"use client";

import { useEffect } from "react";
import { useGameStore } from "@/store/useGameStore";

export function ThemeHydrator() {
  const hydrate = useGameStore((s) => s.hydrate);
  useEffect(() => {
    hydrate();
  }, [hydrate]);
  return null;
}
