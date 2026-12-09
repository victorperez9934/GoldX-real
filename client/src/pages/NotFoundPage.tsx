import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="max-w-lg space-y-4">
        <p className="text-xs tracking-[0.18em] text-primary uppercase">404</p>
        <h1 className="font-serif text-4xl tracking-tight">This page is not part of GoldX.</h1>
        <Button asChild>
          <Link to="/">Back to overview</Link>
        </Button>
      </div>
    </div>
  );
}
