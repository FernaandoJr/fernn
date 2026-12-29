import type { ReactNode } from "react";

export function ArticleLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-[78vh] w-11/12 max-w-4xl py-18 text-lg text-muted-foreground">
      <h1 className="mb-10 text-[clamp(2.375rem,5vw,4rem)] leading-tight font-semibold tracking-tight text-foreground">
        {title}
      </h1>
      {children}
    </main>
  );
}
