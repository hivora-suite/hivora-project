"use client";

import { ImageUp, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { PageHeader, useSession } from "@/components/app-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/input";
import { useCompany, useSetCompany } from "@/lib/api/hooks";
import { useI18n } from "@/lib/i18n";

const LOGO_BYTES = 256 * 1024;

/** The instance's identity on every quote (D45): the admin sets it. */
export default function CompanyPage() {
  const { t, errorMessage } = useI18n();
  const { can } = useSession();
  const { data: company } = useCompany();
  const save = useSetCompany();
  const [logo, setLogo] = useState<string | null | undefined>(undefined); // undefined: unchanged
  const [tooBig, setTooBig] = useState(false);
  if (!can("admin")) return <Alert>{t("company.adminOnly")}</Alert>;
  if (!company) return null;
  const shown = logo === undefined ? company.logo : logo;

  const pick = (file: File | undefined) => {
    if (!file) return;
    setTooBig(file.size > LOGO_BYTES);
    if (file.size > LOGO_BYTES) return;
    const reader = new FileReader();
    reader.onload = () => setLogo(String(reader.result));
    reader.readAsDataURL(file);
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    save.mutate({ name: String(f.get("name")), address: String(f.get("address")), legal: String(f.get("legal")), logo: shown ?? null }, { onSuccess: () => setLogo(undefined) });
  };

  return (
    <>
      <PageHeader title={t("company.title")} />
      <Card className="max-w-3xl">
        <CardContent className="pt-6">
          <form className="grid gap-5" onSubmit={submit}>
            <p className="text-sm text-muted-foreground">{t("company.intro")}</p>
            <div className="grid gap-1.5">
              <Label htmlFor="company-name">{t("company.name")}</Label>
              <Input id="company-name" name="name" defaultValue={company.name} maxLength={200} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="company-address">{t("company.address")}</Label>
              <Textarea id="company-address" name="address" defaultValue={company.address} rows={3} maxLength={1000} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="company-legal">{t("company.legal")}</Label>
              <Textarea id="company-legal" name="legal" defaultValue={company.legal} rows={2} maxLength={1000} placeholder={t("company.legalHint")} />
            </div>
            <div className="grid gap-2">
              <span className="text-sm font-medium">{t("company.logo")}</span>
              <div className="flex flex-wrap items-center gap-3">
                <div className="grid h-20 w-48 place-items-center rounded-md border bg-card p-2">
                  {shown ? <img src={shown} alt={t("company.logo")} className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-muted-foreground">{t("company.noLogo")}</span>}
                </div>
                <Button asChild variant="outline">
                  <label>
                    <ImageUp /> {t("company.pickLogo")}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
                  </label>
                </Button>
                {shown && (
                  <Button type="button" variant="ghost" onClick={() => setLogo(null)}>
                    <Trash2 /> {t("company.removeLogo")}
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{t("company.logoHint")}</p>
            </div>
            {tooBig && <Alert tone="danger">{t("error.logo")}</Alert>}
            {save.error && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
            {save.isSuccess && <Alert>{t("company.saved")}</Alert>}
            <Button type="submit" loading={save.isPending} className="justify-self-start">
              {t("common.save")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
