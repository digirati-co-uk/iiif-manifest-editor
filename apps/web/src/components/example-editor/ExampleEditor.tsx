"use client";

import { Vault } from "@iiif/helpers";
import { upgrade } from "@iiif/parser/upgrader";
import type { Manifest } from "@iiif/presentation-3";
import { useTranslations } from "@manifest-editor/i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ManifestEditor } from "manifest-editor";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useWebUiResources } from "../../i18n/WebResources";
import { createManifestFromVault } from "../browser-editor/browser-state";
import type { Example } from "../example-listing/ExampleListing";
import styles from "./ExampleEditor.module.css";

export default function ExampleEditor({
  example,
  previous,
  next,
}: {
  example: Example;
  previous?: Example;
  next?: Example;
}) {
  const t = useTranslations("web");
  const webUiResources = useWebUiResources();
  const router = useRouter();
  const client = useQueryClient();
  const [vault] = useState(() => new Vault());
  const { data, isError, refetch } = useQuery({
    queryKey: ["iiif-manifest-example", example.url],
    queryFn: async ({ signal }) => {
      const response = await fetch(example.url, { signal });
      if (!response.ok) throw new Error(response.statusText);
      const manifest = upgrade(await response.json());
      if (!manifest?.id || manifest.type !== "Manifest" || !Array.isArray(manifest.items)) {
        throw new Error("Invalid example manifest");
      }
      return manifest as Manifest;
    },
    staleTime: Infinity,
    retry: false,
  });

  const copy = useMutation({
    mutationFn: (id: string) => createManifestFromVault(vault, id),
    onSuccess: (project) => {
      void client.invalidateQueries({ queryKey: ["browser-projects"] });
      router.push(`/editor/${project.id}`);
    },
  });

  return (
    <main className={styles.preview}>
      <div className={styles.bar}>
        <Link href="/?tab=examples">{t("examples.all")}</Link>
        <div className={styles.title}>
          <h1>{example.label}</h1>
          <a href={example.url} target="_blank" rel="noreferrer">
            {example.source} ↗
          </a>{" "}
          · <small>{t("examples.intro")}</small>
        </div>
        {previous && (
          <Link href={`/examples/${previous.id}`} title={previous.label}>
            {t("examples.previous")}
          </Link>
        )}
        {next && (
          <Link href={`/examples/${next.id}`} title={next.label}>
            {t("examples.next")}
          </Link>
        )}
        {data && (
          <button disabled={copy.isPending || copy.isSuccess} onClick={() => copy.mutate(data.id)}>
            {copy.isPending || copy.isSuccess ? t("feedback.loading") : t("examples.edit")}
          </button>
        )}
      </div>
      {copy.isError && (
        <p role="alert" className="p-2 text-red-700">
          {t("feedback.createFailed")}
        </p>
      )}
      {isError ? (
        <div role="alert" className="p-4">
          <p>{t("browser.openFailed")}</p>
          <button className="underline" onClick={() => refetch()}>
            {t("route.retry")}
          </button>
        </div>
      ) : data ? (
        <div className="w-full flex flex-1 max-w-full min-w-0 min-h-0">
          <ManifestEditor
            localisation={webUiResources}
            resource={{ id: data.id, type: "Manifest" }}
            vault={vault}
            data={data}
          />
        </div>
      ) : (
        <output className="p-4">{t("feedback.loading")}</output>
      )}
    </main>
  );
}
