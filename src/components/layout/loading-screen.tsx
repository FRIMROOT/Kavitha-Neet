import { BookOpenText } from "lucide-react";

export function LoadingScreen({ label = "Checking your session…" }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background aurora-bg px-6 py-12">
      <div className="w-full max-w-xs text-center">
        <div aria-hidden="true" className="relative mx-auto grid size-24 place-items-center">
          <div className="absolute inset-0 rounded-full border border-primary/20" />
          <div className="workspace-loading-orbit absolute inset-0 rounded-full border-2 border-transparent border-t-primary border-r-primary/55" />
          <div className="grid size-[3.75rem] place-items-center rounded-[20px] bg-gradient-to-br from-[#4b2e83] to-[#9671f6] text-white shadow-lg shadow-primary/25">
            <BookOpenText className="size-7" strokeWidth={1.7} />
          </div>
        </div>
        <p className="mt-6 font-heading text-xl font-bold text-foreground">Kavitha NEET AI</p>
        <p role="status" className="mt-2 text-sm text-muted">{label}</p>
      </div>
    </div>
  );
}
