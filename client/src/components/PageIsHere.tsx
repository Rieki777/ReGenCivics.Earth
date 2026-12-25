import { useEffect } from "react";
import { useLocation } from "wouter";
import { thenTheRest } from "@/lib/firstScreen";
import { pageArrived } from "@/lib/pageIdle";

/**
 * Mounts with a page, once its code has arrived (App.tsx puts one beside every
 * page). From here on the menus' code may load (lib/pageIdle.ts), and the
 * sections far down the page come in (lib/firstScreen.ts).
 *
 * With each page: they share one place in the app, so this one stays from page
 * to page, and the address tells it that another has come. It is drawn with
 * that page, so not before its code is there.
 */
export function PageIsHere(): null {
  const [location] = useLocation();
  useEffect(() => {
    pageArrived();
    thenTheRest();
  }, [location]);
  return null;
}
