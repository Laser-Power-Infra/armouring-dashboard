import { redirect } from "next/navigation";
import { plantOf } from "@/lib/plant-request";

export default async function CardsIndex({ params }: PageProps<"/[plant]/cards">) {
  redirect(`/${await plantOf(params)}/cards/production`);
}
