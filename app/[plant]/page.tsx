import { redirect } from "next/navigation";
import { plantOf } from "@/lib/plant-request";

export default async function PlantIndex({ params }: PageProps<"/[plant]">) {
  redirect(`/${await plantOf(params)}/club-run`);
}
