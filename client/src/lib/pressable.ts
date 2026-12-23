import type { KeyboardEvent } from "react";

/**
 * Props that let a block (a row, a card) work as a button: Tab reaches it,
 * Enter and Space press it, and screen readers call it a button. Use it only
 * where nothing inside is a control of its own (a link, a button, a field);
 * for a row that holds controls, put a real button on its title instead.
 *
 * Why: rows built as `<div onClick>` worked for a mouse and a finger, and Tab
 * skipped them, so keyboard and switch users could not open a claim, choose
 * an email template or step through the tokenomics (gate 1c, 2026-12-22).
 */
export function pressable(onPress: () => void) {
  return {
    role: "button" as const,
    tabIndex: 0,
    onClick: onPress,
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      // A key pressed inside a nested element belongs to that element.
      if (e.target !== e.currentTarget) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onPress();
      }
    },
  };
}
