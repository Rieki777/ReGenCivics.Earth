/**
 * The full-screen layer a hand-made panel opens in (usePanel gives it its
 * keyboard side).
 *
 * It goes on <body>. A page is a layer of its own, so a panel inside one stays
 * under the tab bar and the floating buttons whatever its z-index says, and a
 * perspective or transform around it shrinks "the whole screen" to that element.
 *
 * data-panel-layer is what useModalOpen looks for: the floating buttons that
 * share this height step aside while a panel is open.
 */
import type { ComponentProps } from "react";
import { createPortal } from "react-dom";

export function PanelLayer({ className = "", ...rest }: ComponentProps<"div">) {
  return createPortal(<div data-panel-layer="" className={`fixed inset-0 z-[60] ${className}`} {...rest} />, document.body);
}
