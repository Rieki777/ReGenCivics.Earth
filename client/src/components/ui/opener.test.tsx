/** Every shared window gives focus back to what opened it (WCAG 2.4.3). */
import { useState, type ReactNode } from "react";
import { expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogTitle } from "./alert-dialog";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./dropdown-menu";
import { Sheet, SheetContent, SheetTitle } from "./sheet";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
Element.prototype.scrollIntoView ??= () => {};

type Shown = { open: boolean; onOpenChange: (open: boolean) => void };
const kinds: Record<string, (p: Shown & { children?: ReactNode }) => ReactNode> = {
  dialog: ({ children, ...p }) => <Dialog {...p}><DialogContent aria-describedby={undefined}><DialogTitle>Window</DialogTitle>{children}</DialogContent></Dialog>,
  sheet: ({ children, ...p }) => <Sheet {...p}><SheetContent aria-describedby={undefined}><SheetTitle>Window</SheetTitle>{children}</SheetContent></Sheet>,
  alert: ({ children, ...p }) => <AlertDialog {...p}><AlertDialogContent aria-describedby={undefined}><AlertDialogTitle>Window</AlertDialogTitle><AlertDialogCancel>No</AlertDialogCancel>{children}</AlertDialogContent></AlertDialog>,
};

const closed = () => waitFor(() => expect(screen.queryByText("Window")).toBeNull());
const escape = () => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" }));
const focusOn = (name: string) => waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name })));

it.each(Object.keys(kinds))("%s, opened by a button of our own", async (kind) => {
  const Window = kinds[kind]!;
  function Page() {
    const [open, setOpen] = useState(false);
    return <><button>Before</button><button onClick={() => setOpen(true)}>Open it</button><Window open={open} onOpenChange={setOpen} /></>;
  }
  render(<Page />);
  const button = screen.getByRole("button", { name: "Open it" });
  button.focus();
  fireEvent.click(button);
  await screen.findByText("Window");
  await waitFor(() => expect(document.activeElement).not.toBe(button));
  await escape();
  await closed();
  await focusOn("Open it");
});

it("also when a field in the window takes focus by itself, and where a click doesn't focus the button (Safari)", async () => {
  function Page() {
    const [open, setOpen] = useState(false);
    return <><button onClick={() => setOpen(true)}><span>Write</span></button>{kinds.dialog!({ open, onOpenChange: setOpen, children: <input autoFocus aria-label="Words" /> })}</>;
  }
  render(<Page />);
  expect(document.activeElement).toBe(document.body);
  fireEvent.click(screen.getByText("Write"));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Words")));
  await escape();
  await closed();
  await focusOn("Write");
});

it("opened from a menu, focus goes to the menu's button", async () => {
  function Page() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <DropdownMenu><DropdownMenuTrigger>More</DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem onSelect={() => setOpen(true)}>Edit</DropdownMenuItem></DropdownMenuContent></DropdownMenu>
        {kinds.dialog!({ open, onOpenChange: setOpen })}
      </>
    );
  }
  render(<Page />);
  const more = screen.getByRole("button", { name: "More" });
  more.focus();
  fireEvent.keyDown(more, { key: "Enter" });
  const item = await screen.findByRole("menuitem", { name: "Edit" });
  item.focus();
  fireEvent.keyDown(item, { key: "Enter" });
  await screen.findByText("Window");
  await waitFor(() => expect(screen.queryByRole("menuitem")).toBeNull());
  await escape();
  await closed();
  await focusOn("More");
});

it("a window over a window goes back into the first", async () => {
  function Page() {
    const [first, setFirst] = useState(false);
    const [second, setSecond] = useState(false);
    return (
      <>
        <button onClick={() => setFirst(true)}>First</button>
        <Dialog open={first} onOpenChange={setFirst}>
          <DialogContent aria-describedby={undefined}><DialogTitle>One</DialogTitle><button onClick={() => setSecond(true)}>Second</button></DialogContent>
        </Dialog>
        {kinds.alert!({ open: second, onOpenChange: setSecond })}
      </>
    );
  }
  render(<Page />);
  const open = async (name: string, title: string) => {
    const button = await screen.findByRole("button", { name });
    button.focus();
    fireEvent.click(button);
    await screen.findByText(title);
  };
  await open("First", "One");
  await open("Second", "Window");
  await escape();
  await closed();
  await focusOn("Second");
  await escape();
  await waitFor(() => expect(screen.queryByText("One")).toBeNull());
  await focusOn("First");
});

it("leaves focus where the page puts it, and a Trigger works as before", async () => {
  function Page() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>Ask</button><button id="next">Next</button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent aria-describedby={undefined} onCloseAutoFocus={(e) => { e.preventDefault(); document.getElementById("next")?.focus(); }}><DialogTitle>Window</DialogTitle></DialogContent>
        </Dialog>
        <Dialog><DialogTrigger>Trigger</DialogTrigger><DialogContent aria-describedby={undefined}><DialogTitle>Triggered</DialogTitle></DialogContent></Dialog>
      </>
    );
  }
  render(<Page />);
  const ask = screen.getByRole("button", { name: "Ask" });
  ask.focus();
  fireEvent.click(ask);
  await screen.findByText("Window");
  await escape();
  await closed();
  await focusOn("Next");
  const trigger = screen.getByRole("button", { name: "Trigger" });
  trigger.focus();
  fireEvent.click(trigger);
  await screen.findByText("Triggered");
  await escape();
  await waitFor(() => expect(screen.queryByText("Triggered")).toBeNull());
  await focusOn("Trigger");
});
