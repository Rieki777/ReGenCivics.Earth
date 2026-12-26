import { quietly } from "@/lib/pressFailed";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Loader2, Trash2, Upload, X } from "lucide-react";
import { useCallback, useId, useRef, useState } from "react";

type UploadedFile = {
  name: string;
  url: string;
  size: number;
  type: string;
};

type FileUploadProps = {
  value: UploadedFile[];
  onChange: (files: UploadedFile[]) => void;
  maxFiles?: number;
  maxSizeMB?: number;
  accept?: string;
  label?: string;
  helperText?: string;
  /** "dark" on the site's dark cards. The default is for white form cards. */
  tone?: "light" | "dark";
  /** Marks the field as the one that needs attention. */
  invalid?: boolean;
  /** Id of text elsewhere that describes the field, such as its error. */
  describedBy?: string;
};

/** Browsers leave some types blank or name them their own way. The server checks
 *  the declared type against the file's first bytes, so name it by extension. */
const TYPE_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
};

const extensionOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

function acceptedExtensions(accept: string): string[] {
  return accept.split(",").map((part) => part.trim().replace(/^\./, "").toLowerCase()).filter(Boolean);
}

/** "JPG, PNG or PDF" */
export function describeAccept(accept: string): string {
  const names = acceptedExtensions(accept).filter((ext) => ext !== "jpeg").map((ext) => ext.toUpperCase());
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names[0] ?? "";
}

/** Say what to do about it. The server's own words, when they are for people. */
export function uploadErrorMessage(err: unknown, fileName: string): string {
  const e = err as { data?: { code?: string }; message?: string } | null;
  const code = e?.data?.code;
  if (code === "UNAUTHORIZED") return "Sign in to upload files.";
  if (code === "TOO_MANY_REQUESTS") return "That was a lot of files at once. Wait a minute, then try again.";
  if (code === "BAD_REQUEST" && e?.message?.startsWith("File content does not match")) {
    return `"${fileName}" is a different kind of file than its name says. Open it, save it again as JPG, PNG or PDF, and upload that.`;
  }
  if (e?.message?.startsWith("Content type not allowed")) {
    return `We can't take "${fileName}". Save it as JPG, PNG or PDF and upload that.`;
  }
  return `"${fileName}" did not upload. Check your connection and try again.`;
}

export function FileUpload({
  value = [],
  onChange,
  maxFiles = 5,
  maxSizeMB = 10,
  accept = ".pdf,.jpg,.jpeg,.png,.webp,.gif,.mp4",
  label = "Upload Documents",
  helperText = "Drag and drop files here, or click to browse",
  tone = "light",
  invalid = false,
  describedBy,
}: FileUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  const dark = tone === "dark";
  const full = value.length >= maxFiles;
  // The list as it is when a file has arrived. Others can have come meanwhile.
  const latest = useRef(value);
  latest.current = value;

  const uploadMutation = trpc.files.upload.useMutation(quietly);

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;

      setError(null);

      // Check max files limit
      if (value.length + files.length > maxFiles) {
        setError(`You can add up to ${maxFiles} files. Remove one to add another.`);
        return;
      }

      const filesToUpload = Array.from(files);
      const allowed = acceptedExtensions(accept);

      for (const file of filesToUpload) {
        // The file picker filters by type, a drop does not.
        if (!allowed.includes(extensionOf(file.name))) {
          setError(`We can't take "${file.name}" here. Use ${describeAccept(accept)}.`);
          return;
        }
        if (file.size > maxSizeMB * 1024 * 1024) {
          setError(`"${file.name}" is ${formatFileSize(file.size)}. Files can be up to ${maxSizeMB} MB each.`);
          return;
        }
      }

      setIsUploading(true);
      const uploadedFiles: UploadedFile[] = [];
      let current = filesToUpload[0].name;

      try {
        for (const file of filesToUpload) {
          current = file.name;
          // Convert file to base64
          const base64 = await fileToBase64(file);
          const contentType = TYPE_BY_EXTENSION[extensionOf(file.name)] ?? file.type;

          // Upload via tRPC
          const result = await uploadMutation.mutateAsync({
            fileName: file.name,
            fileData: base64,
            contentType,
          });

          uploadedFiles.push({
            name: file.name,
            url: result.url,
            size: file.size,
            type: contentType,
          });
        }
      } catch (err) {
        console.error("Upload error:", err);
        setError(uploadErrorMessage(err, current));
      } finally {
        // The ones that made it stay, even when a later one failed.
        if (uploadedFiles.length > 0) onChange([...latest.current, ...uploadedFiles]);
        setIsUploading(false);
      }
    },
    [value, onChange, maxFiles, maxSizeMB, accept, uploadMutation]
  );

  const removeFile = (index: number) => {
    const newFiles = [...value];
    newFiles.splice(index, 1);
    onChange(newFiles);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    handleFiles(e.dataTransfer.files);
  };

  const getFileIcon = (type: string) => {
    if (type.startsWith("image/")) return "🖼️";
    if (type.startsWith("video/")) return "🎬";
    if (type.includes("pdf")) return "📄";
    if (type.includes("word") || type.includes("document")) return "📝";
    return "📎";
  };

  const quiet = dark ? "text-white/80" : "text-[#1a472a]/80";

  return (
    <div className="space-y-3">
      {label && (
        <label
          htmlFor={inputId}
          className={cn("block text-sm font-medium", dark ? "text-white" : "text-[#1a472a]")}
        >
          {label}
        </label>
      )}

      {/* Drop Zone */}
      <div
        className={cn(
          "relative border-2 border-dashed rounded-lg p-6 transition-colors",
          "focus-within:ring-2 focus-within:ring-offset-2",
          dark
            ? "focus-within:ring-[#7dd87d] focus-within:ring-offset-[#0d2818]"
            : "focus-within:ring-[#1a472a] focus-within:ring-offset-white",
          dragActive
            ? "border-[#7dd87d] bg-[#7dd87d]/10"
            : invalid
              ? dark ? "border-red-300" : "border-red-700"
              : dark
                ? "border-white/60 hover:border-[#7dd87d]"
                : "border-[#1a472a]/60 hover:border-[#1a472a]",
          isUploading && "pointer-events-none opacity-60",
        )}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        <input
          id={inputId}
          type="file"
          multiple
          accept={accept}
          onChange={(e) => {
            const files = e.target.files;
            void handleFiles(files);
            // Clear it, so choosing the same file again after an error fires.
            // handleFiles copied the list before its first await.
            e.target.value = "";
          }}
          aria-invalid={invalid || undefined}
          aria-describedby={[helpId, error ? errorId : null, describedBy].filter(Boolean).join(" ")}
          // tap-audit-ok: invisible file input over its own dropzone, taps are the point
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
          disabled={isUploading || full}
        />

        <div className="text-center">
          {isUploading ? (
            <div className="flex flex-col items-center gap-2" role="status">
              <Loader2 className={cn("w-8 h-8 animate-spin", dark ? "text-[#7dd87d]" : "text-[#4a7c59]")} />
              <p className={cn("text-sm", quiet)}>Uploading...</p>
            </div>
          ) : (
            <div id={helpId}>
              <Upload className={cn("w-8 h-8 mx-auto mb-2", quiet)} aria-hidden="true" />
              <p className={cn("text-sm", quiet)}>
                {full ? "That's the most this form takes. Remove a file to add another." : helperText}
              </p>
              <p className={cn("text-xs mt-1", quiet)}>
                {describeAccept(accept)}. Up to {maxFiles} files, {maxSizeMB} MB each
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Error Message */}
      {error && (
        <div
          id={errorId}
          role="alert"
          className={cn("flex items-start gap-2 text-sm", dark ? "text-red-200" : "text-red-700")}
        >
          <X className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      {/* Uploaded Files List */}
      {value.length > 0 && (
        <ul className="space-y-2">
          {value.map((file, index) => (
            <li
              key={file.url}
              className="flex items-center gap-3 p-3 bg-[#f0ebe3] rounded-lg"
            >
              <span className="text-xl" aria-hidden="true">{getFileIcon(file.type)}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[#1a472a] truncate">
                  {file.name}
                </p>
                <p className="text-xs text-[#1a472a]/80">
                  {formatFileSize(file.size)}
                </p>
              </div>
              <a
                href={file.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`View ${file.name}`}
                className="inline-flex min-h-11 items-center px-2 text-[#1a472a] underline text-sm"
              >
                View
              </a>
              <button
                type="button"
                onClick={() => removeFile(index)}
                aria-label={`Remove ${file.name}`}
                className="inline-flex size-11 flex-shrink-0 items-center justify-center rounded-md text-red-700 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-[#1a472a]"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Helper function to convert file to base64
function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const result = reader.result as string;
      // Remove the data URL prefix (e.g., "data:image/png;base64,")
      const base64 = result.split(",")[1];
      resolve(base64);
    };
    reader.onerror = (error) => reject(error);
  });
}

export default FileUpload;
