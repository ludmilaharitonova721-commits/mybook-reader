import { BookOpen, Sparkles } from "lucide-react";

interface BrandMarkProps {
  compact?: boolean;
  className?: string;
}

/** One consistent visual signature shared by the reader, blog and audio spaces. */
export default function BrandMark({ compact = false, className = "" }: BrandMarkProps) {
  return (
    <div className={`inline-flex min-w-0 items-center gap-2.5 ${className}`}>
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-indigo-500 to-sky-500 text-white shadow-lg shadow-violet-500/20">
        <BookOpen className="h-5 w-5" strokeWidth={1.8} />
        <Sparkles className="absolute -right-1 -top-1 h-3.5 w-3.5 text-amber-300 drop-shadow" />
      </span>
      <span className="min-w-0 leading-tight">
        <span className="block whitespace-nowrap text-sm font-extrabold tracking-[0.075em]">MYBOOK <span className="text-violet-400">UNIVERSE</span></span>
        {!compact && <span className="mt-1 block text-[11px] font-medium text-muted-foreground">Твоя книжная вселенная</span>}
      </span>
    </div>
  );
}
