import { SearchX } from "lucide-react";
import { t } from "@/i18n";
import { tx } from "@/i18n/rich";

const NotFound = () => {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm space-y-3 text-center">
        <SearchX className="mx-auto h-8 w-8 text-muted-foreground" strokeWidth={1.25} />
        <h1 className="text-lg font-medium">{t("notFound.title")}</h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {tx("notFound.text", {
            example: <span className="font-mono text-xs">/restaurant/nom-du-restaurant</span>,
          })}
        </p>
      </div>
    </div>
  );
};

export default NotFound;
