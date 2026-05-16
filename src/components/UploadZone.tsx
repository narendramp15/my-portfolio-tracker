"use client";

import { useRef, useState, DragEvent, ChangeEvent, FormEvent } from "react";

interface Props {
  onParsed: (data: unknown) => void;
  onError: (msg: string) => void;
}

export default function UploadZone({ onParsed, onError }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fileName, setFileName] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [pwError, setPwError] = useState("");

  async function upload(file: File, pw?: string) {
    if (!file.name.toLowerCase().endsWith(".pdf")) {
      onError("Please upload a PDF file.");
      return;
    }
    setFileName(file.name);
    setLoading(true);

    try {
      const fd = new FormData();
      fd.append("file", file);
      if (pw) fd.append("password", pw);
      const res = await fetch("/api/parse-cas", { method: "POST", body: fd });
      const json = await res.json();

      if (res.status === 401 && json.needsPassword) {
        setPendingFile(file);
        setPwError(pw ? json.error : "");
        return;
      }

      if (!res.ok || json.error) {
        onError(json.error ?? "Parsing failed.");
      } else {
        setPendingFile(null);
        setPassword("");
        setPwError("");
        onParsed(json);
      }
    } catch {
      onError("Network error — please try again.");
    } finally {
      setLoading(false);
    }
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) upload(file);
  }

  function onChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) upload(file);
  }

  function onSubmitPassword(e: FormEvent) {
    e.preventDefault();
    if (pendingFile && password) upload(pendingFile, password);
  }

  function cancelPassword() {
    setPendingFile(null);
    setPassword("");
    setPwError("");
    setFileName("");
  }

  if (pendingFile) {
    return (
      <form
        onSubmit={onSubmitPassword}
        className="flex flex-col gap-4 rounded-2xl border-2 border-zinc-300 bg-zinc-50 p-12 text-center"
      >
        <svg
          className="mx-auto h-12 w-12 text-zinc-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
          />
        </svg>
        <div>
          <p className="font-semibold text-zinc-800">Password required</p>
          <p className="mt-1 text-sm text-zinc-500">
            <span className="font-medium">{fileName}</span> is
            password-protected.
          </p>
        </div>
        <input
          type="password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Enter PDF password"
          className="mx-auto w-full max-w-xs rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-800 focus:border-blue-500 focus:outline-none"
        />
        {pwError && <p className="text-sm text-red-600">{pwError}</p>}
        <div className="flex justify-center gap-3">
          <button
            type="button"
            onClick={cancelPassword}
            className="rounded-lg px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-200"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading || !password}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? "Unlocking…" : "Unlock & parse"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div
      className={[
        "flex flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-12 text-center transition-colors cursor-pointer",
        dragging
          ? "border-blue-500 bg-blue-50"
          : "border-zinc-300 hover:border-zinc-400 bg-zinc-50",
      ].join(" ")}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".pdf"
        className="hidden"
        onChange={onChange}
      />

      {loading ? (
        <>
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-500 border-t-transparent" />
          <p className="text-sm text-zinc-600">
            Parsing <span className="font-medium">{fileName}</span>…
          </p>
        </>
      ) : (
        <>
          <svg
            className="h-12 w-12 text-zinc-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"
            />
          </svg>
          <div>
            <p className="font-semibold text-zinc-800">
              Drop your CAS PDF here
            </p>
            <p className="mt-1 text-sm text-zinc-500">
              or click to browse — PDF only
            </p>
          </div>
          <p className="text-xs text-zinc-400">
            Supports CAMS &amp; KFintech Consolidated Account Statements
          </p>
        </>
      )}
    </div>
  );
}
