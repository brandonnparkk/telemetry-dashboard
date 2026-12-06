type LoadingTextProps = {
  loadingText?: string
}

export function LoadingText({ loadingText = 'Loading...' }: LoadingTextProps) {
  return (
    <div
      role="status"
      className="flex items-center gap-2 text-sm text-slate-600"
    >
      <span
        aria-hidden="true"
        className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-700"
      />
      {loadingText}
    </div>
  )
}
