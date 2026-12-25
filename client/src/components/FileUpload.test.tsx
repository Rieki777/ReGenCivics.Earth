import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { FileUpload, describeAccept, uploadErrorMessage } from "./FileUpload";

const upload = vi.fn();
vi.mock("@/lib/trpc", () => ({
  trpc: { files: { upload: { useMutation: () => ({ mutateAsync: upload }) } } },
}));

type Files = Parameters<typeof FileUpload>[0]["value"];

function Form({ start = [] as Files, ...props }: { start?: Files; accept?: string; maxFiles?: number; maxSizeMB?: number }) {
  const [files, setFiles] = useState<Files>(start);
  return <FileUpload label="Screenshots and files" value={files} onChange={setFiles} {...props} />;
}

const picture = (name: string, type = "image/png") => new File(["x"], name, { type });
const choose = (...files: File[]) =>
  fireEvent.change(screen.getByLabelText("Screenshots and files"), { target: { files } });

beforeEach(() => {
  upload.mockReset().mockImplementation(async ({ fileName }: { fileName: string }) => ({
    url: `https://assets.regencivics.earth/uploads/${fileName}`,
  }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("FileUpload", () => {
  it("uploads a file and lists it", async () => {
    render(<Form />);
    choose(picture("balance.png"));
    expect(await screen.findByText("balance.png")).toBeDefined();
    expect(screen.getByRole("link", { name: "View balance.png" })).toBeDefined();
  });

  it("names the type by extension, because browsers leave some blank", async () => {
    render(<Form />);
    choose(picture("photo.JPG", ""));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    expect(upload.mock.calls[0][0].contentType).toBe("image/jpeg");
  });

  it("turns down a dropped file the server would refuse, before sending it", async () => {
    render(<Form accept=".jpg,.png,.pdf" />);
    choose(picture("notes.docx"));
    expect((await screen.findByRole("alert")).textContent).toContain("JPG, PNG or PDF");
    expect(upload).not.toHaveBeenCalled();
  });

  it("says how big a file is when it is too big", async () => {
    render(<Form maxSizeMB={0} />);
    choose(picture("huge.png"));
    expect((await screen.findByRole("alert")).textContent).toContain("up to 0 MB");
    expect(upload).not.toHaveBeenCalled();
  });

  it("keeps a file that came to the list while another was going up", async () => {
    let arrive = () => {};
    upload.mockImplementation(() => new Promise((ok) => { arrive = () => ok({ url: "https://x/mine.pdf" }); }));
    const onChange = vi.fn();
    const phone = { name: "phone.pdf", url: "https://x/phone.pdf", size: 1, type: "application/pdf" };
    const list = (value: Files) => <FileUpload label="Screenshots and files" value={value} onChange={onChange} />;
    const { rerender } = render(list([]));
    choose(new File(["%PDF"], "mine.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    rerender(list([phone]));
    arrive();
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.calls[0][0].map((f: { name: string }) => f.name)).toEqual(["phone.pdf", "mine.pdf"]);
  });

  it("keeps the files that made it when a later one fails", async () => {
    upload.mockImplementation(async ({ fileName }: { fileName: string }) => {
      if (fileName === "two.png") throw new Error("Failed to fetch");
      return { url: `https://assets.regencivics.earth/uploads/${fileName}` };
    });
    render(<Form />);
    choose(picture("one.png"), picture("two.png"));
    expect(await screen.findByText("one.png")).toBeDefined();
    expect(screen.getByRole("alert").textContent).toContain('"two.png" did not upload');
  });

  it("removes a file by name", async () => {
    render(<Form start={[{ name: "old.png", url: "https://a.example/old.png", size: 1, type: "image/png" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove old.png" }));
    expect(screen.queryByText("old.png")).toBeNull();
  });
});

describe("what the uploader says", () => {
  it("lists formats once each", () => {
    expect(describeAccept(".jpg,.jpeg,.png,.pdf")).toBe("JPG, PNG or PDF");
    expect(describeAccept(".pdf")).toBe("PDF");
  });

  it("gives a next step for each error the server sends", () => {
    const err = (code: string, message = "") => ({ data: { code }, message });
    expect(uploadErrorMessage(err("UNAUTHORIZED"), "a.png")).toMatch(/Sign in/);
    expect(uploadErrorMessage(err("TOO_MANY_REQUESTS"), "a.png")).toMatch(/Wait a minute/);
    expect(uploadErrorMessage(err("BAD_REQUEST", "File content does not match the declared type"), "a.png")).toMatch(/different kind of file/);
    expect(uploadErrorMessage(new Error("Unexpected token '<'"), "a.png")).toMatch(/did not upload/);
  });
});
