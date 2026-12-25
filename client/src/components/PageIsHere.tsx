import { useEffect } from "react";
import { thenTheRest } from "@/lib/firstScreen";
import { pageArrived } from "@/lib/pageIdle";

/**
 * Mounts with a page, once its code has arrived (App.tsx puts one beside every
 * page). From here on the menus' code may load (lib/pageIdle.ts), and the
 * sections far down the page come in (lib/firstScreen.ts).
 */
export function PageIsHere(): null {
  useEffect(() => {
    pageArrived();
    thenTheRest();
  }, []);
  return null;
}
