import { Suspense, type ReactNode } from "react";
import { MainNav } from "@/components/dash/main-nav";
import type { SideExtra } from "@/components/dash/sidebar";
import { flowThemeStyle } from "@/components/flow/theme";
import { ViewSwitch } from "@/components/flow/view-switch";
import { flowView } from "./_view";

/**
 * A Business Flow page's frame: the app's top bar (with the page's views as sidebar sub-items, `side`), then the page in
 * the brand colours. In the page, not the layout, because the views follow the page's search params.
 */
export function FlowFrame({ side, children }: { side?: SideExtra; children: ReactNode }) {
  return (
    <>
      <header className="sticky top-(--bar,0px) z-20 print:hidden">
        <MainNav plant="kgp" side={side} />
      </header>
      <div className="flex flex-1 flex-col text-ink" style={flowThemeStyle}>
        {children}
      </div>
    </>
  );
}

/** The reader's view choice, for the page header's actions. */
export function FlowViewSwitch() {
  return (
    <Suspense fallback={null}>
      <CurrentView />
    </Suspense>
  );
}

async function CurrentView() {
  return <ViewSwitch view={await flowView()} />;
}
