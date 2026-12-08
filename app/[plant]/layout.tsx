import { plantOf } from "@/lib/plant-request";
import { DEMO_LABEL, PLANTS } from "@/lib/plants";
import { DeliveryBanner } from "@/components/factory/delivery-banner";

export const generateStaticParams = () => Object.keys(PLANTS).map((plant) => ({ plant }));

/** Every page of a plant. A demo plant says so on top of every page; --bar keeps the pages' sticky headers below it. */
export default async function PlantLayout({ children, params }: LayoutProps<"/[plant]">) {
  const plant = await plantOf(params);
  // MD R6: production orders with their delivery location pending, on top of every page.
  if (PLANTS[plant].status !== "demo")
    return (
      <>
        <DeliveryBanner plant={plant} />
        {children}
      </>
    );
  return (
    <div className="flex flex-1 flex-col [--bar:2rem]">
      <div role="note" className="sticky top-0 z-30 flex h-8 items-center justify-center bg-critical text-label font-semibold tracking-wide text-white print:hidden">
        {DEMO_LABEL}
      </div>
      <DeliveryBanner plant={plant} />
      {children}
    </div>
  );
}
