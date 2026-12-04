interface PagePlaceholderProps {
    title: string;
    description: string;
  }
  
  export function PagePlaceholder({
    title,
    description,
  }: PagePlaceholderProps) {
    return (
      <main className="p-6">
        <div className="rounded-xl border border-border bg-card p-6">
          <h1 className="text-2xl font-semibold tracking-tight">
            {title}
          </h1>
  
          <p className="mt-2 text-sm text-muted-foreground">
            {description}
          </p>
        </div>
      </main>
    );
  }