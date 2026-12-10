import { plantOf } from "@/lib/plant-request";
import { DEMO_LABEL, PLANTS } from "@/lib/plants";

export const generateStaticParams = () => Object.keys(PLANTS).map((plant) => ({ plant }));

/** Every page of a plant. A demo plant says so on top of every page; --bar keeps the pages' sticky headers below it. */
export default async function PlantLayout({ children, params }: LayoutProps<"/[plant]">) {
  if (PLANTS[await plantOf(params)].status !== "demo") return children;
  return (
    <div className="flex flex-1 flex-col [--bar:2rem]">
      <div role="note" className="topbar sticky top-0 z-30 flex h-8 items-center justify-center bg-critical text-label font-semibold tracking-wide text-white print:hidden">
        {DEMO_LABEL}
      </div>
      {children}
    </div>
  );
}
