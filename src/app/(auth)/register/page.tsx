import type { Metadata } from "next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { SavingRepairNote } from "@/components/saving-repair-note";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = {
  title: "Create account",
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ save?: string }>;
}) {
  const { save } = await searchParams;
  return (
    <Card className="glass border-border/60 shadow-2xl shadow-primary/5">
      <CardHeader className="text-center">
        <CardTitle className="font-display text-2xl">Create your account</CardTitle>
        <CardDescription>
          Submit repairs, track progress live, and earn loyalty discounts
        </CardDescription>
      </CardHeader>
      <CardContent>
        {save ? <SavingRepairNote token={save} /> : null}
        <RegisterForm save={save} />
      </CardContent>
    </Card>
  );
}
